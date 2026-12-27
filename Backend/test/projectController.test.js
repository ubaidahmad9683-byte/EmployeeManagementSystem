const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const projects = require("../controllers/projectController");

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
  };
}

test("project list scopes results to the selected client", async () => {
  const originalExecute = pool.execute;
  let query;
  pool.execute = async (sql, params) => {
    query = { sql, params };
    return [[]];
  };
  try {
    const res = response();
    await projects.list({ query: { clientId: "client-id" } }, res, error => { throw error; });
    assert.match(query.sql, /p\.ClientId = \?/);
    assert.deepEqual(query.params, ["client-id"]);
    assert.deepEqual(res.body, []);
  } finally {
    pool.execute = originalExecute;
  }
});

test("project create rejects an unknown client before inserting", async () => {
  const originalExecute = pool.execute;
  const statements = [];
  pool.execute = async (sql, params) => {
    statements.push({ sql, params });
    return [[]];
  };
  try {
    const res = response();
    await projects.create(
      { body: { projectName: "Project", clientId: "missing-client" }, user: { sub: "user-id" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.equal(statements.length, 1);
    assert.match(statements[0].sql, /FROM Clients/);
  } finally {
    pool.execute = originalExecute;
  }
});

test("project update refuses to change client when the client does not exist", async () => {
  const originalExecute = pool.execute;
  const statements = [];
  pool.execute = async (sql, params) => {
    statements.push({ sql, params });
    if (sql.includes("FROM Projects")) return [[{ Id: "project-id" }]];
    return [[]];
  };
  try {
    const res = response();
    await projects.update(
      {
        params: { projectId: "project-id" },
        body: { projectName: "Project", projectCode: "PRJ-00001", clientId: "missing-client" },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.equal(statements.length, 2);
    assert.ok(statements.every(({ sql }) => !sql.startsWith("UPDATE Projects")));
  } finally {
    pool.execute = originalExecute;
  }
});

test("project update persists a changed project code", async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const updates = [];
  const transaction = { began: false, committed: false, rolledBack: false };
  pool.execute = async (sql, params) => {
    if (sql.includes("FROM Projects WHERE Id")) return [[{ Id: "project-id" }]];
    if (sql.includes("FROM Clients WHERE Id")) return [[{ Id: "client-id" }]];
    if (sql.includes("ProjectCode = ? AND Id <> ?")) return [[]];
    throw new Error(`Unexpected query outside transaction: ${sql}`);
  };
  pool.getConnection = async () => ({
    beginTransaction: async () => { transaction.began = true; },
    execute: async (sql, params) => {
      if (sql.startsWith("UPDATE Projects")) {
        updates.push({ sql, params });
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("INSERT INTO ProjectActivities")) return [{ affectedRows: 1 }];
      throw new Error(`Unexpected transaction query: ${sql}`);
    },
    commit: async () => { transaction.committed = true; },
    rollback: async () => { transaction.rolledBack = true; },
    release: () => {},
  });
  try {
    const res = response();
    await projects.update(
      {
        params: { projectId: "project-id" },
        body: {
          projectName: "Project",
          projectCode: "PRJ-00002",
          clientId: "client-id",
          status: "Draft",
        },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 200);
    assert.equal(updates.length, 1);
    assert.match(updates[0].sql, /SET ProjectCode=\?, ProjectName=\?/);
    assert.equal(updates[0].params[0], "PRJ-00002");
    assert.deepEqual(transaction, { began: true, committed: true, rolledBack: false });
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("project update rolls back when its activity record cannot be written", async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const transaction = { began: false, committed: false, rolledBack: false };
  pool.execute = async sql => {
    if (sql.includes("FROM Projects WHERE Id")) return [[{ Id: "project-id" }]];
    if (sql.includes("FROM Clients WHERE Id")) return [[{ Id: "client-id" }]];
    if (sql.includes("ProjectCode = ? AND Id <> ?")) return [[]];
    throw new Error(`Unexpected query outside transaction: ${sql}`);
  };
  pool.getConnection = async () => ({
    beginTransaction: async () => { transaction.began = true; },
    execute: async sql => {
      if (sql.startsWith("UPDATE Projects")) return [{ affectedRows: 1 }];
      if (sql.includes("INSERT INTO ProjectActivities")) throw new Error("activity insert failed");
      throw new Error(`Unexpected transaction query: ${sql}`);
    },
    commit: async () => { transaction.committed = true; },
    rollback: async () => { transaction.rolledBack = true; },
    release: () => {},
  });
  try {
    const res = response();
    let forwardedError;
    await projects.update(
      {
        params: { projectId: "project-id" },
        body: {
          projectName: "Project",
          projectCode: "PRJ-00002",
          clientId: "client-id",
          status: "Draft",
        },
        user: { sub: "user-id" },
      },
      res,
      error => { forwardedError = error; },
    );
    assert.match(forwardedError.message, /activity insert failed/);
    assert.deepEqual(transaction, { began: true, committed: false, rolledBack: true });
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("project update rejects duplicate codes without updating the record", async () => {
  const originalExecute = pool.execute;
  let updateAttempted = false;
  pool.execute = async sql => {
    if (sql.includes("FROM Projects WHERE Id")) return [[{ Id: "project-id" }]];
    if (sql.includes("FROM Clients WHERE Id")) return [[{ Id: "client-id" }]];
    if (sql.includes("ProjectCode = ? AND Id <> ?")) return [[{ Id: "other-project" }]];
    if (sql.startsWith("UPDATE Projects")) updateAttempted = true;
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await projects.update(
      {
        params: { projectId: "project-id" },
        body: {
          projectName: "Project",
          projectCode: "PRJ-00002",
          clientId: "client-id",
          status: "Draft",
        },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.equal(updateAttempted, false);
  } finally {
    pool.execute = originalExecute;
  }
});

test("project update rejects invalid dates and budgets before querying", async () => {
  const originalExecute = pool.execute;
  let queryCount = 0;
  pool.execute = async () => {
    queryCount += 1;
    return [[]];
  };
  try {
    const res = response();
    await projects.update(
      {
        params: { projectId: "project-id" },
        body: {
          projectName: "Project",
          projectCode: "PRJ-00002",
          clientId: "client-id",
          status: "Draft",
          startDate: "2026-05-10",
          endDate: "2026-05-09",
          budget: -1,
        },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.equal(queryCount, 0);
  } finally {
    pool.execute = originalExecute;
  }
});
