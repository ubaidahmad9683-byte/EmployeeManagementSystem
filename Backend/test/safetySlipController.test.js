const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const safetySlips = require("../controllers/safetySlipController");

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

function validSlip(overrides = {}) {
  return {
    clientId: "client-id",
    projectSiteId: "__new__",
    projectSiteName: "North site",
    slipDate: "2026-12-24",
    safetyType: "General Safety Permit",
    priority: "Medium",
    departmentId: "department-id",
    workLocation: "North site, floor 2",
    employeeId: "employee-id",
    supervisorEmployeeId: "supervisor-id",
    workerCount: 2,
    workDescription: "Inspect and repair electrical equipment.",
    workCategory: "Electrical",
    workStartDate: "2026-12-24",
    workEndDate: "2026-12-24",
    workStartTime: "09:00",
    workEndTime: "11:00",
    potentialHazards: ["Electrical exposure"],
    riskLevel: "Medium",
    safetyPrecautions: "Isolate the power supply before starting work.",
    ppeChecklist: { helmet: true, safetyShoes: true },
    safetyChecklist: {
      workplaceInspected: "Yes",
      emergencyExitAvailable: "Yes",
      firstAidAvailable: "Yes",
      fireSafetyChecked: "Yes",
      electricalSafetyChecked: "Yes",
      warningSignsDisplayed: "Yes",
      workersBriefed: "Yes",
    },
    safetyOfficerEmployeeId: "officer-id",
    managerEmployeeId: "manager-id",
    ...overrides,
  };
}

test("safety slip create validates the work window before opening a transaction", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => {
    throw new Error("Invalid input must not reach the database.");
  };
  try {
    const res = response();
    await safetySlips.create(
      {
        body: validSlip({ workEndTime: "08:30" }),
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.ok(res.body.errors.workEndTime);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("safety slip create writes the project, permit and initial audit event transactionally", async () => {
  const originalGetConnection = pool.getConnection;
  const originalExecute = pool.execute;
  const employeeIds = ["employee-id", "supervisor-id", "officer-id", "manager-id"];
  const queries = [];
  let committed = false;
  let rolledBack = false;
  pool.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => { committed = true; },
    rollback: async () => { rolledBack = true; },
    release() {},
    execute: async (sql, params = []) => {
      queries.push({ sql, params });
      if (sql.includes("FROM Clients")) return [[{ Id: "client-id" }]];
      if (sql.includes("FROM Departments")) return [[{ Id: "department-id" }]];
      if (sql.includes("FROM Employees")) return [employeeIds.map(Id => ({ Id }))];
      return [{ affectedRows: 1 }];
    },
  });
  pool.execute = async (sql, params = []) => {
    if (sql.includes("FROM SafetySlips AS s")) {
      return [[{
        id: params[0],
        projectSiteId: "project-id",
        employeeId: "employee-id",
        clientId: "client-id",
        clientName: "Test Client",
        projectSiteName: "North site",
        slipNumber: "SS-2026-A1B2C3D4",
        slipDate: "2026-12-24",
        approvalStatus: "Pending",
        validUntil: "2026-12-24",
        potentialHazards: '["Electrical exposure"]',
        ppeChecklist: '{"helmet":true}',
        safetyChecklist: '{"workplaceInspected":"Yes"}',
        attachmentId: null,
      }]];
    }
    if (sql.includes("FROM SafetySlipDocuments")) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await safetySlips.create(
      { body: validSlip(), user: { sub: "user-id" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 201);
    assert.match(res.body.slipNumber, /^SS-\d{4}-[A-F0-9]{8}$/);
    assert.equal(res.body.status, "Pending");
    assert.deepEqual(res.body.potentialHazards, ["Electrical exposure"]);
    assert.equal(committed, true);
    assert.equal(rolledBack, false);
    assert.ok(queries.some(query => query.sql.includes("INSERT INTO PostRecords")));
    assert.ok(queries.some(query => query.sql.includes("INSERT INTO SafetySlips")));
    assert.ok(queries.some(query => query.sql.includes("INSERT INTO SafetySlipApprovals")));
  } finally {
    pool.getConnection = originalGetConnection;
    pool.execute = originalExecute;
  }
});

test("safety slip review requires a rejection reason", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => {
    throw new Error("A missing rejection reason must not reach the database.");
  };
  try {
    const res = response();
    await safetySlips.review(
      {
        body: { status: "Rejected" },
        params: { safetySlipId: "slip-id" },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.ok(res.body.errors.rejectionReason);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("safety slip review rejects invalid workflow transitions without updating the record", async () => {
  const originalGetConnection = pool.getConnection;
  let rolledBack = false;
  let updateCalled = false;
  pool.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => { rolledBack = true; },
    release() {},
    execute: async sql => {
      if (sql.startsWith("SELECT ApprovalStatus")) {
        return [[{ ApprovalStatus: "Approved", ValidUntil: "2099-12-31" }]];
      }
      if (sql.startsWith("UPDATE SafetySlips")) updateCalled = true;
      return [{ affectedRows: 1 }];
    },
  });
  try {
    const res = response();
    await safetySlips.review(
      {
        body: { status: "Pending" },
        params: { safetySlipId: "slip-id" },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.equal(rolledBack, true);
    assert.equal(updateCalled, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});
