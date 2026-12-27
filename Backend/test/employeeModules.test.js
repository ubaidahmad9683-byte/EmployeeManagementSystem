const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const c = require("../controllers/employeeModulesController");

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send() { return this; },
    location(value) { this.locationValue = value; return this; },
  };
}

test("employee catalog list uses parameterless mysql execute", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /FROM `Departments`/);
    return [[{ id: "1", name: "Engineering" }]];
  };
  try {
    const res = response();
    await c.catalogGetAll({ params: { catalog: "departments" } }, res, (error) => { throw error; });
    assert.deepEqual(res.body, [{ id: "1", name: "Engineering" }]);
  } finally { pool.execute = original; }
});

test("active position list returns position IDs and names", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /PositionId AS id, PositionName AS name/);
    assert.match(sql, /IsActive = 1/);
    return [[{ id: "position-manager", name: "Manager" }]];
  };
  try {
    const res = response();
    await c.positionsList({}, res, (error) => { throw error; });
    assert.deepEqual(res.body, [{ id: "position-manager", name: "Manager" }]);
  } finally { pool.execute = original; }
});

test("employees by position use the requested PositionId", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params = []) => {
    if (sql.includes("FROM `Positions`")) return [[{ PositionId: params[0] }]];
    assert.match(sql, /WHERE PositionId = \?/);
    assert.deepEqual(params, ["position-manager"]);
    return [[{ employeeId: "employee-1", employeeCode: "EMP-1", employeeName: "Manager" }]];
  };
  try {
    const res = response();
    await c.employeesByPosition(
      { params: { positionId: "position-manager" } },
      res,
      (error) => { throw error; },
    );
    assert.equal(res.body[0].employeeId, "employee-1");
  } finally { pool.execute = original; }
});

test("employee catalog create parameterizes identifier and name", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /INSERT INTO `Departments`/);
    assert.equal(params.length, 2);
    assert.equal(params[1], "Engineering");
    return [{ affectedRows: 1 }];
  };
  try {
    const res = response();
    await c.catalogCreate({ params: { catalog: "departments" }, body: { name: "Engineering" } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.name, "Engineering");
  } finally { pool.execute = original; }
});

test("geography create parameterizes parent and name", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    if (/SELECT Id FROM `Countries`/.test(sql)) return [[{ Id: "country-1" }]];
    assert.match(sql, /INSERT INTO `States` \(Id, Name, CountryId\)/);
    assert.equal(params[2], "country-1");
    return [{ affectedRows: 1 }];
  };
  try {
    const res = response();
    await c.geographyCreateState({ method: "POST", params: { countryId: "country-1" }, body: { name: "Maharashtra" } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.name, "Maharashtra");
  } finally { pool.execute = original; }
});
