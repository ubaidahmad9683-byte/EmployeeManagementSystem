const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const c = require("../controllers/employeeCrmController");

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
  };
}

test("employee search matches the separated first and last names", async () => {
  const originalExecute = pool.execute;
  const params = [];
  pool.execute = async (sql, queryParams = []) => {
    if (sql.includes("COUNT(*) AS total")) {
      assert.match(sql, /e\.FirstName LIKE \? OR e\.LastName LIKE \?/);
      assert.deepEqual(queryParams, Array(6).fill("%Alex%"));
      return [[{ total: 1 }]];
    }
    assert.match(sql, /e\.FirstName LIKE \? OR e\.LastName LIKE \?/);
    params.push(...queryParams);
    return [[{ id: "employee-1", firstName: "Alex", lastName: "Employee" }]];
  };
  try {
    const res = response();
    await c.search({ query: { search: "Alex" } }, res, (error) => { throw error; });
    assert.deepEqual(params, [...Array(6).fill("%Alex%"), 20, 0]);
    assert.equal(res.body.items[0].lastName, "Employee");
  } finally {
    pool.execute = originalExecute;
  }
});

test("employee search filters both the paginated results and count by employment status", async () => {
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 3 }]];
    return [[{ id: "employee-1", employmentStatus: "Inactive" }]];
  };
  try {
    const res = response();
    await c.search({
      query: { search: "Alex", employmentStatus: "Inactive", page: "2", pageSize: "5" },
    }, res, error => { throw error; });
    assert.equal(calls.length, 2);
    for (const { sql, params } of calls) {
      assert.match(sql, /e\.EmploymentStatus = \?/);
      assert.match(sql, /e\.FirstName LIKE \? OR e\.LastName LIKE \?/);
      assert.deepEqual(params.slice(0, 7), ["Inactive", ...Array(6).fill("%Alex%")]);
    }
    assert.deepEqual(calls[0].params, ["Inactive", ...Array(6).fill("%Alex%"), 5, 5]);
    assert.deepEqual(calls[1].params, ["Inactive", ...Array(6).fill("%Alex%")]);
    assert.equal(res.body.totalCount, 3);
  } finally {
    pool.execute = originalExecute;
  }
});

test("employee creation stores split names and a validated active PositionId", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM `Positions`")) return [[{ PositionId: "position-manager" }]];
    if (sql.includes("INSERT INTO Employees")) return [{ affectedRows: 1 }];
    if (sql.includes("SELECT e.Id AS id")) {
      return [[{ id: "employee-1", firstName: "Alex", lastName: "Employee", fullName: "Alex Employee", positionId: "position-manager", positionName: "Manager" }]];
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.createEmployee(
      { body: { firstName: "Alex", lastName: "Employee", positionId: "position-manager" }, user: { sub: "admin-id" } },
      res,
      (error) => { throw error; },
    );
    const insert = queries.find(({ sql }) => sql.includes("INSERT INTO Employees"));
    assert.match(insert.sql, /FirstName, LastName, FullName/);
    assert.equal(insert.params[2], "Alex");
    assert.equal(insert.params[3], "Employee");
    assert.equal(insert.params[4], "Alex Employee");
    assert.equal(insert.params[19], "position-manager");
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.positionName, "Manager");
  } finally { pool.execute = original; }
});

test("employee creation splits a legacy FullName request", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM `Positions`")) return [[{ PositionId: "position-manager" }]];
    if (sql.includes("INSERT INTO Employees")) return [{ affectedRows: 1 }];
    if (sql.includes("SELECT e.Id AS id")) return [[{ id: "employee-1" }]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.createEmployee(
      { body: { fullName: "Alex Maria Employee", positionId: "position-manager" } },
      res,
      (error) => { throw error; },
    );
    const insert = queries.find(({ sql }) => sql.includes("INSERT INTO Employees"));
    assert.equal(insert.params[2], "Alex");
    assert.equal(insert.params[3], "Maria Employee");
    assert.equal(insert.params[4], "Alex Maria Employee");
  } finally { pool.execute = original; }
});

test("employee creation rejects inactive or missing positions", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /IsActive = 1/);
    return [[]];
  };
  try {
    const res = response();
    await c.createEmployee(
      { body: { fullName: "Alex Employee", positionId: "inactive-position" } },
      res,
      (error) => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /active employee position/);
  } finally { pool.execute = original; }
});

test("employee updates validate and persist the selected active position", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("FROM `Positions`")) return [[{ PositionId: "position-manager" }]];
    if (sql.includes("UPDATE Employees")) return [{ affectedRows: 1 }];
    if (sql.includes("FROM Employees e")) return [[{ id: "employee-1", positionId: "position-manager", positionName: "Manager" }]];
    if (sql.includes("FROM EmployeeDocuments")) return [[]];
    if (sql.includes("EmployeePanCards") || sql.includes("EmployeeAadhaarCards")) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.updateEmployee(
      { params: { employeeId: "employee-1" }, body: { positionId: " position-manager " } },
      res,
      (error) => { throw error; },
    );
    const update = queries.find(({ sql }) => sql.includes("UPDATE Employees"));
    assert.match(update.sql, /`PositionId` = \?/);
    assert.deepEqual(update.params, ["position-manager", "employee-1"]);
    assert.equal(res.body.positionName, "Manager");
  } finally { pool.execute = original; }
});

test("employee updates keep split names and the legacy FullName in sync", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("UPDATE Employees")) return [{ affectedRows: 1 }];
    if (sql.includes("FROM Employees e")) {
      return [[{ id: "employee-1", firstName: "Alex", lastName: "Updated", fullName: "Alex Updated" }]];
    }
    if (sql.includes("FROM EmployeeDocuments")) return [[]];
    if (sql.includes("EmployeePanCards") || sql.includes("EmployeeAadhaarCards")) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.updateEmployee(
      { params: { employeeId: "employee-1" }, body: { firstName: "Alex", lastName: "Updated" } },
      res,
      (error) => { throw error; },
    );
    const update = queries.find(({ sql }) => sql.includes("UPDATE Employees"));
    assert.match(update.sql, /`FirstName` = \?/);
    assert.match(update.sql, /`LastName` = \?/);
    assert.match(update.sql, /`FullName` = \?/);
    assert.deepEqual(update.params.slice(0, 3), ["Alex", "Updated", "Alex Updated"]);
    assert.equal(res.body.fullName, "Alex Updated");
  } finally { pool.execute = original; }
});

test("employee updates preserve an existing last name when only first name changes", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("SELECT FirstName, LastName")) {
      return [[{ FirstName: "Alex", LastName: "Employee" }]];
    }
    if (sql.includes("UPDATE Employees")) return [{ affectedRows: 1 }];
    if (sql.includes("FROM Employees e")) {
      return [[{ id: "employee-1", firstName: "Alexandra", lastName: "Employee", fullName: "Alexandra Employee" }]];
    }
    if (sql.includes("FROM EmployeeDocuments")) return [[]];
    if (sql.includes("EmployeePanCards") || sql.includes("EmployeeAadhaarCards")) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.updateEmployee(
      { params: { employeeId: "employee-1" }, body: { firstName: "Alexandra" } },
      res,
      (error) => { throw error; },
    );
    const update = queries.find(({ sql }) => sql.includes("UPDATE Employees"));
    assert.deepEqual(update.params.slice(0, 3), ["Alexandra", "Employee", "Alexandra Employee"]);
    assert.equal(res.body.lastName, "Employee");
  } finally { pool.execute = original; }
});

test("employee edit saves address, skills, and work history in one transaction", async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const statements = [];
  let committed = false;
  const connection = {
    beginTransaction: async () => {},
    commit: async () => { committed = true; },
    rollback: async () => {},
    release: () => {},
    execute: async (sql, params = []) => {
      statements.push({ sql, params });
      if (sql.includes("SELECT Id FROM Employees")) return [[{ Id: "employee-1" }]];
      return [{ affectedRows: 1 }];
    },
  };
  pool.execute = async (sql) => {
    if (sql.includes("FROM `Positions`")) return [[{ PositionId: "position-manager" }]];
    if (sql.includes("FROM Employees e")) return [[{ id: "employee-1", firstName: "Alex" }]];
    if (sql.includes("FROM EmployeeDocuments")) return [[]];
    if (sql.includes("EmployeePanCards") || sql.includes("EmployeeAadhaarCards")) return [[]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await c.updateEmployee({
      params: { employeeId: "employee-1" },
      body: {
        firstName: "Alex",
        lastName: "Employee",
        positionId: "position-manager",
        permanentAddressDetails: {
          addressLine1: "12 Main Street",
          addressLine2: null,
          countryId: "country-1",
          stateId: "state-1",
          districtId: "district-1",
          city: "Example City",
          pinCode: "123456",
          landmark: null,
        },
        presentAddressDetails: null,
        isPresentAddressSameAsPermanent: true,
        skillIds: ["skill-1"],
        workExperiences: [{
          id: null,
          companyName: "Example Co",
          jobTitle: "Engineer",
          employmentType: "Full-Time",
          workLocation: "Example City",
          workMode: "Hybrid",
          startDate: "2020-01-01",
          endDate: null,
          currentlyWorkingHere: true,
          skillsAndTechnologies: ["TypeScript"],
          jobResponsibilities: "Maintained applications.",
          projectDescription: null,
          noticePeriod: "",
          reasonForLeaving: null,
        }],
      },
    }, res, error => { throw error; });
    assert.equal(committed, true);
    assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO PermanentAddress")));
    assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO PresentAddress")));
    assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO EmployeeSkills")));
    const experienceInsert = statements.find(({ sql }) => sql.includes("INSERT INTO EmployeeWorkExperiences"));
    assert.ok(experienceInsert);
    assert.match(experienceInsert.sql, /EmployerName, JobTitle, EmploymentType, WorkLocation/);
    assert.equal(experienceInsert.params[2], "Example Co");
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("employee export returns every matching non-deleted employee without pagination", async () => {
  const original = pool.execute;
  const exported = [{ employeeId: "employee-1" }, { employeeId: "employee-2" }];
  pool.execute = async (sql, params = []) => {
    assert.match(sql, /WHERE e\.IsDeleted = 0 AND e\.EmploymentStatus = \? AND \(e\.FirstName LIKE \?/);
    assert.doesNotMatch(sql, /\bLIMIT\b|\bOFFSET\b/);
    assert.deepEqual(params, ["Inactive", ...Array(6).fill("%Alex%")]);
    return [exported];
  };
  try {
    const res = response();
    await c.exportEmployees({ query: { search: "Alex", employmentStatus: "Inactive" } }, res, error => { throw error; });
    assert.deepEqual(res.body, exported);
  } finally { pool.execute = original; }
});

test("employee deletion is soft and preserves linked records", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params = []) => {
    assert.match(sql, /UPDATE Employees SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP/);
    assert.match(sql, /WHERE Id = \? AND IsDeleted = 0/);
    assert.deepEqual(params, ["employee-1"]);
    return [{ affectedRows: 1 }];
  };
  try {
    const res = response();
    await c.deleteEmployee({ params: { employeeId: "employee-1" } }, res, error => { throw error; });
    assert.equal(res.statusCode, 204);
  } finally { pool.execute = original; }
});

test("employee view returns related records and only masked identity values", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    if (sql.includes("FROM Employees e")) {
      return [[{
        id: "employee-1",
        firstName: "Alex",
        lastName: "Employee",
        userId: "user-1",
        skillIdsCsv: "",
        isPresentAddressSameAsPermanent: 1,
      }]];
    }
    if (sql.includes("FROM EmployeeDocuments")) return [[]];
    if (sql.includes("FROM EmployeeWorkExperiences")) {
      return [[{
        id: "experience-1",
        companyName: "Example Co",
        skillsAndTechnologiesJson: "[\"TypeScript\"]",
        currentlyWorkingHere: 1,
      }]];
    }
    if (sql.includes("FROM EmployeeEmergencyContacts")) return [[{ id: "contact-1", contactName: "Jordan" }]];
    if (sql.includes("EmployeePanCards")) return [[{ lastFour: "1234" }]];
    if (sql.includes("EmployeeAadhaarCards")) return [[{ lastFour: "5678" }]];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.employeeView({ params: { employeeId: "employee-1" } }, res, error => { throw error; });
    assert.equal(res.body.employee.hasLinkedAccount, true);
    assert.equal(res.body.workExperiences[0].skillsAndTechnologies[0], "TypeScript");
    assert.equal(res.body.emergencyContacts[0].contactName, "Jordan");
    assert.equal(res.body.panLastFour, "1234");
    assert.equal(res.body.aadhaarLastFour, "5678");
    assert.equal(res.body.employee.panNumber, null);
    assert.equal(res.body.employee.aadhaarNumber, null);
  } finally { pool.execute = original; }
});
