const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const c = require("../controllers/portedController");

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
    send() {
      return this;
    },
  };
}

test("approver employee options include all active employees regardless of position", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /e\.EmploymentStatus = 'Active'/);
    assert.match(sql, /e\.IsDeleted = 0/);
    assert.doesNotMatch(sql, /`Positions`|Manager/);
    assert.match(sql, /LEFT JOIN `Departments` d ON d\.Id = e\.DepartmentId/);
    return [[
      {
        employeeId: "employee-staff",
        employeeCode: "EMP-STAFF",
        employeeName: "Active Staff",
        departmentId: "department-1",
        departmentName: "Operations",
        userId: "user-1",
        employmentStatus: "Active",
      },
      {
        employeeId: "employee-no-position",
        employeeCode: "EMP-NONE",
        employeeName: "Active Employee without Position",
        departmentId: null,
        departmentName: null,
        userId: null,
        employmentStatus: "Active",
      },
    ]];
  };
  try {
    const res = response();
    await c.listApproverEmployees({}, res, (error) => { throw error; });
    assert.equal(res.body.employees.length, 2);
    assert.equal(res.body.employees[0].employeeId, "employee-staff");
    assert.equal(res.body.employees[0].departmentName, "Operations");
    assert.equal(res.body.employees[0].hasActiveAccount, true);
    assert.equal(res.body.employees[1].employeeId, "employee-no-position");
    assert.equal(res.body.employees[1].hasActiveAccount, false);
  } finally { pool.execute = original; }
});

test("job posting list includes department and designation names for the grid", async () => {
  const original = pool.execute;
  pool.execute = async sql => {
    assert.match(sql, /LEFT JOIN `Departments` AS d ON d\.Id = jp\.DepartmentId/);
    assert.match(sql, /LEFT JOIN `Designations` AS des ON des\.Id = jp\.DesignationId/);
    return [[{
      id: "job-1",
      jobTitle: "Engineer",
      departmentId: "department-1",
      departmentName: "Engineering",
      designationId: "designation-1",
      designationName: "Developer",
    }]];
  };
  try {
    const res = response();
    await c.listJobPosts({}, res, error => { throw error; });
    assert.equal(res.body[0].departmentName, "Engineering");
    assert.equal(res.body[0].designationName, "Developer");
  } finally {
    pool.execute = original;
  }
});

test("job posting creation validates and persists catalog assignments", async () => {
  const original = pool.execute;
  const calls = [];
  pool.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM `Departments`")) return [[{ Id: "department-1" }]];
    if (sql.includes("FROM `Designations`")) return [[{ Id: "designation-1" }]];
    assert.match(sql, /DepartmentId, DesignationId/);
    return [{ affectedRows: 1 }];
  };
  try {
    const res = response();
    await c.createJobPost({
      body: {
        jobTitle: "Engineer",
        description: "Build reliable services",
        location: "Remote",
        vacancyCount: 2,
        employmentType: "Full-Time",
        departmentId: "department-1",
        designationId: "designation-1",
      },
      user: { sub: "admin-1" },
    }, res, error => { throw error; });
    assert.equal(res.statusCode, 201);
    const insert = calls.find(call => call.sql.includes("INSERT INTO `JobPosts`"));
    assert.ok(insert);
    assert.equal(insert.params[5], "department-1");
    assert.equal(insert.params[6], "designation-1");
    assert.equal(res.body.status, "Draft");
  } finally {
    pool.execute = original;
  }
});

test("job posting updates details and status without treating unchanged rows as missing", async () => {
  const original = pool.execute;
  const calls = [];
  pool.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM `Departments`")) return [[{ Id: "department-1" }]];
    if (sql.includes("SELECT Id FROM `JobPosts`")) return [[{ Id: "job-1" }]];
    if (sql.startsWith("UPDATE `JobPosts`")) return [{ affectedRows: 0 }];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.updateJobPost({
      params: { jobId: "job-1" },
      body: {
        jobTitle: "Senior Engineer",
        departmentId: "department-1",
        status: "Published",
      },
    }, res, error => { throw error; });
    const update = calls.find(call => call.sql.startsWith("UPDATE `JobPosts`"));
    assert.ok(update);
    assert.match(update.sql, /`JobTitle` = \?/);
    assert.match(update.sql, /`DepartmentId` = \?/);
    assert.match(update.sql, /`Status` = \?/);
    assert.equal(res.statusCode, 200);
  } finally {
    pool.execute = original;
  }
});

test("job posting deletion preserves linked applications", async () => {
  const original = pool.execute;
  let deleted = false;
  pool.execute = async sql => {
    if (sql.includes("SELECT Id FROM `JobPosts`")) return [[{ Id: "job-1" }]];
    if (sql.includes("COUNT(*) AS total FROM `JobApplications`")) return [[{ total: 2 }]];
    if (sql.startsWith("DELETE FROM `JobPosts`")) deleted = true;
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.removeJobPost({ params: { jobId: "job-1" } }, res, error => { throw error; });
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /applications are linked/);
    assert.equal(deleted, false);
  } finally {
    pool.execute = original;
  }
});

test("job posting deletion removes an unlinked posting", async () => {
  const original = pool.execute;
  let deleted = false;
  pool.execute = async sql => {
    if (sql.includes("SELECT Id FROM `JobPosts`")) return [[{ Id: "job-1" }]];
    if (sql.includes("COUNT(*) AS total FROM `JobApplications`")) return [[{ total: 0 }]];
    if (sql.startsWith("DELETE FROM `JobPosts`")) {
      deleted = true;
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.removeJobPost({ params: { jobId: "job-1" } }, res, error => { throw error; });
    assert.equal(res.statusCode, 204);
    assert.equal(deleted, true);
  } finally {
    pool.execute = original;
  }
});

test("manpower requirement deletion refuses to remove requirements with linked records", async () => {
  const originalGetConnection = pool.getConnection;
  let rolledBack = false;
  let deleted = false;
  const connection = {
    async beginTransaction() {},
    async commit() { assert.fail("requirements with linked records must not be deleted"); },
    async rollback() { rolledBack = true; },
    release() {},
    async execute(sql) {
      if (sql.includes("SELECT Id FROM `ManpowerRequirements`")) return [[{ Id: "requirement-1" }]];
      if (sql.includes("information_schema.KEY_COLUMN_USAGE")) {
        return [[{ tableName: "EmployeeAssignments", columnName: "ManpowerRequirementId" }]];
      }
      if (sql.includes("FROM `EmployeeAssignments`")) return [[{ 1: 1 }]];
      if (sql.includes("DELETE FROM `ManpowerRequirements`")) deleted = true;
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await c.removeManpowerRequirement(
      { params: { requirementId: "requirement-1" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /assignments or linked records/);
    assert.equal(rolledBack, true);
    assert.equal(deleted, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("manpower requirement deletion commits when no linked records exist", async () => {
  const originalGetConnection = pool.getConnection;
  let committed = false;
  let deleted = false;
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() { assert.fail("unlinked requirements should be deleted"); },
    release() {},
    async execute(sql) {
      if (sql.includes("SELECT Id FROM `ManpowerRequirements`")) return [[{ Id: "requirement-1" }]];
      if (sql.includes("information_schema.KEY_COLUMN_USAGE")) return [[]];
      if (sql.includes("DELETE FROM `ManpowerRequirements`")) {
        deleted = true;
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await c.removeManpowerRequirement(
      { params: { requirementId: "requirement-1" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 204);
    assert.equal(committed, true);
    assert.equal(deleted, true);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("manpower overview includes client and current allocation details", async () => {
  const originalExecute = pool.execute;
  pool.execute = async sql => {
    assert.match(sql, /LEFT JOIN `Clients` c ON c\.Id = mr\.ClientId/);
    assert.match(sql, /AS AllocatedCount/);
    assert.match(sql, /AS JoinedCount/);
    assert.match(sql, /AS AssignmentCount/);
    return [[{
      Id: "requirement-1",
      ClientId: "client-1",
      ClientName: "Example Client",
      JobRole: "Security Officer",
      RequiredCount: 4,
      RequiredExperienceYears: "1.5",
      WorkLocation: "Bengaluru",
      Status: "Approved",
      AllocatedCount: "2",
      JoinedCount: "1",
      AssignmentCount: "2",
    }]];
  };
  try {
    const res = response();
    await c.manpowerOverview({ query: { weekStart: "2026-12-07" } }, res, error => { throw error; });
    assert.equal(res.body.requirements[0].clientName, "Example Client");
    assert.equal(res.body.requirements[0].allocatedCount, 2);
    assert.equal(res.body.requirements[0].joinedCount, 1);
  } finally {
    pool.execute = originalExecute;
  }
});

test("manpower requirement update validates allocation capacity and persists its fields", async () => {
  const originalGetConnection = pool.getConnection;
  let updatedValues;
  let committed = false;
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() { assert.fail("valid requirement details must commit"); },
    release() {},
    async execute(sql, params = []) {
      if (sql.includes("SELECT Id, ClientId FROM `ManpowerRequirements`")) {
        return [[{ Id: "requirement-1", ClientId: "client-1" }]];
      }
      if (sql.includes("SELECT Id FROM `Clients`")) return [[{ Id: "client-1" }]];
      if (sql.includes("SELECT COUNT(*) AS assignmentCount")) return [[{ assignmentCount: 2, allocatedCount: 2 }]];
      if (sql.includes("UPDATE `ManpowerRequirements`")) {
        updatedValues = params;
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await c.updateManpowerRequirement(
      {
        params: { requirementId: "requirement-1" },
        body: {
          clientId: "client-1",
          jobRole: "Security Officer",
          description: "Night shift",
          requiredCount: 3,
          requiredExperienceYears: 1.5,
          workLocation: "Bengaluru",
          joiningDate: "2026-12-20",
          shiftDetails: "Night",
        },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 200);
    assert.equal(committed, true);
    assert.deepEqual(updatedValues, [
      "client-1", "Security Officer", "Night shift", 3, 1.5,
      "Bengaluru", "2026-12-20", "Night", "requirement-1",
    ]);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("manpower requirement update rejects a count below existing allocations", async () => {
  const originalGetConnection = pool.getConnection;
  let rolledBack = false;
  let updateAttempted = false;
  const connection = {
    async beginTransaction() {},
    async commit() { assert.fail("requirement capacity must not be reduced below current allocations"); },
    async rollback() { rolledBack = true; },
    release() {},
    async execute(sql) {
      if (sql.includes("SELECT Id, ClientId FROM `ManpowerRequirements`")) {
        return [[{ Id: "requirement-1", ClientId: "client-1" }]];
      }
      if (sql.includes("SELECT Id FROM `Clients`")) return [[{ Id: "client-1" }]];
      if (sql.includes("SELECT COUNT(*) AS assignmentCount")) return [[{ assignmentCount: 3, allocatedCount: 3 }]];
      if (sql.includes("UPDATE `ManpowerRequirements`")) updateAttempted = true;
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await c.updateManpowerRequirement(
      {
        params: { requirementId: "requirement-1" },
        body: {
          clientId: "client-1",
          jobRole: "Security Officer",
          requiredCount: 2,
          workLocation: "Bengaluru",
        },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.equal(rolledBack, true);
    assert.equal(updateAttempted, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("approver list binds employee DepartmentId to the department name", async () => {
  const original = pool.execute;
  let employeeQueryRan = false;
  pool.execute = async (sql) => {
    if (sql.includes("FROM `Approvers`")) {
      return [[{ ApproverId: "employee-1", ReviewerRoleManaged: 1 }]];
    }
    assert.match(sql, /LEFT JOIN `Departments` d ON d\.Id = e\.DepartmentId/);
    employeeQueryRan = true;
    return [[{
      Id: "employee-1",
      EmployeeCode: "EMP-1",
      FullName: "Manager One",
      DepartmentId: "department-1",
      DepartmentName: "Operations",
      EmploymentStatus: "Active",
    }]];
  };
  try {
    const res = response();
    await c.listApprovers({}, res, (error) => { throw error; });
    assert.equal(employeeQueryRan, true);
    assert.equal(res.body.approvers[0].departmentId, "department-1");
    assert.equal(res.body.approvers[0].departmentName, "Operations");
    assert.equal(res.body.employees[0].departmentName, "Operations");
  } finally { pool.execute = original; }
});

test("approver creation accepts any active employee regardless of position", async () => {
  const original = pool.execute;
  const queries = [];
  pool.execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes("SELECT e.Id, e.EmployeeCode, e.FullName")) {
      assert.match(sql, /e\.Id = \?/);
      assert.match(sql, /e\.EmploymentStatus = 'Active'/);
      assert.match(sql, /e\.IsDeleted = 0/);
      assert.doesNotMatch(sql, /`Positions`|Manager/);
      assert.deepEqual(params, ["employee-staff"]);
      return [[{
        Id: "employee-staff",
        EmployeeCode: "EMP-STAFF",
        FullName: "Active Staff",
        DepartmentId: "department-1",
        DepartmentName: "Operations",
      }]];
    }
    if (sql.includes("SELECT ApproverId FROM `Approvers`")) return [[]];
    if (sql.includes("INSERT INTO `Approvers`")) return [{ affectedRows: 1 }];
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.createApprover({ body: { employeeId: "employee-staff" } }, res, (error) => { throw error; });
    const insert = queries.find(({ sql }) => sql.includes("INSERT INTO `Approvers`"));
    assert.match(insert.sql, /SELECT e\.Id/);
    assert.match(insert.sql, /e\.EmploymentStatus = 'Active'/);
    assert.match(insert.sql, /e\.IsDeleted = 0/);
    assert.doesNotMatch(insert.sql, /`Positions`|Manager/);
    assert.deepEqual(insert.params, [0, "employee-staff"]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.approverId, "employee-staff");
    assert.equal(res.body.departmentName, "Operations");
  } finally { pool.execute = original; }
});

test("approver creation rejects employees already assigned as approvers", async () => {
  const original = pool.execute;
  let insertAttempted = false;
  pool.execute = async (sql) => {
    if (sql.includes("SELECT e.Id, e.EmployeeCode, e.FullName")) {
      assert.doesNotMatch(sql, /`Positions`|Manager/);
      return [[{
        Id: "employee-staff",
        EmployeeCode: "EMP-STAFF",
        FullName: "Active Staff",
        DepartmentId: null,
        DepartmentName: null,
      }]];
    }
    if (sql.includes("SELECT ApproverId FROM `Approvers`")) {
      return [[{ ApproverId: "employee-staff" }]];
    }
    if (sql.includes("INSERT INTO `Approvers`")) insertAttempted = true;
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const res = response();
    await c.createApprover({ body: { employeeId: "employee-staff" } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /already configured as an approver/);
    assert.equal(insertAttempted, false);
  } finally { pool.execute = original; }
});

test("approver creation rejects inactive employees", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /e\.EmploymentStatus = 'Active'/);
    assert.match(sql, /e\.IsDeleted = 0/);
    assert.doesNotMatch(sql, /`Positions`|Manager/);
    return [[]];
  };
  try {
    const res = response();
    await c.createApprover({ body: { employeeId: "inactive-employee" } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /active employee/);
  } finally { pool.execute = original; }
});

test("approver updates reject inactive employees", async () => {
  const originalGetConnection = pool.getConnection;
  let transactionStarted = false;
  pool.getConnection = async () => ({
    beginTransaction: async () => { transactionStarted = true; },
    commit: async () => {},
    rollback: async () => {},
    release() {},
    execute: async (sql, params = []) => {
      if (sql.includes("SELECT ApproverId, ReviewerRoleManaged")) {
        return [[{ ApproverId: "approver-1", ReviewerRoleManaged: 0 }]];
      }
      if (sql.includes("SELECT e.Id, e.EmployeeCode, e.FullName")) {
        assert.match(sql, /e\.Id = \?/);
        assert.match(sql, /e\.EmploymentStatus = 'Active'/);
        assert.match(sql, /e\.IsDeleted = 0/);
        assert.doesNotMatch(sql, /`Positions`|Manager/);
        assert.deepEqual(params, ["inactive-employee"]);
        return [[]];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  });
  try {
    const res = response();
    await c.updateApprover(
      { params: { approverId: "approver-1" }, body: { employeeId: "inactive-employee" } },
      res,
      (error) => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.equal(transactionStarted, false);
  } finally { pool.getConnection = originalGetConnection; }
});

test("approver update accepts any active employee and persists the selected ID", async () => {
  const originalGetConnection = pool.getConnection;
  const queries = [];
  pool.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release() {},
    execute: async (sql, params = []) => {
      queries.push({ sql, params });
      if (sql.includes("SELECT ApproverId, ReviewerRoleManaged")) {
        return [[{ ApproverId: "employee-old", ReviewerRoleManaged: 1 }]];
      }
      if (sql.includes("SELECT e.Id, e.EmployeeCode, e.FullName")) {
        assert.match(sql, /e\.Id = \?/);
        assert.match(sql, /e\.EmploymentStatus = 'Active'/);
        assert.match(sql, /e\.IsDeleted = 0/);
        assert.doesNotMatch(sql, /`Positions`|Manager/);
        assert.deepEqual(params, ["employee-new"]);
        return [[{
          Id: "employee-new",
          EmployeeCode: "EMP-NEW",
          FullName: "New Staff Employee",
          DepartmentId: "department-2",
          DepartmentName: "Finance",
        }]];
      }
      if (sql.includes("SELECT ApproverId FROM `Approvers`")) return [[]];
      if (sql.includes("DELETE FROM `Approvers`")) return [{ affectedRows: 1 }];
      if (sql.includes("INSERT INTO `Approvers`")) {
        assert.match(sql, /e\.EmploymentStatus = 'Active'/);
        assert.match(sql, /e\.IsDeleted = 0/);
        assert.doesNotMatch(sql, /`Positions`|Manager/);
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  });
  try {
    const res = response();
    await c.updateApprover(
      { params: { approverId: "employee-old" }, body: { employeeId: "employee-new" } },
      res,
      (error) => { throw error; },
    );
    const insert = queries.find(({ sql }) => sql.includes("INSERT INTO `Approvers`"));
    assert.deepEqual(insert.params, [1, "employee-new"]);
    assert.equal(res.body.approverId, "employee-new");
    assert.equal(res.body.employeeCode, "EMP-NEW");
    assert.equal(res.body.approverName, "New Staff Employee");
    assert.equal(res.body.departmentId, "department-2");
    assert.equal(res.body.departmentName, "Finance");
  } finally { pool.getConnection = originalGetConnection; }
});

test("roles list uses mysql execute and returns rows", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /FROM `AspNetRoles`/);
    return [[{ Id: "1", Name: "Admin" }]];
  };
  try {
    let body;
    await c.list("AspNetRoles")({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body, [{ id: "1", name: "Admin" }]);
  } finally {
    pool.execute = original;
  }
});

test("billing creation rejects a project that is not mapped to its client", async () => {
  const originalGetConnection = pool.getConnection;
  const queries = [];
  let rolledBack = false;
  pool.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => { rolledBack = true; },
    release() {},
    execute: async (sql, params = []) => {
      queries.push({ sql, params });
      if (sql.includes("FROM `Clients`")) {
        return [[{ Id: "client-id", CompanyAddress: "", CompanyName: "Client" }]];
      }
      if (sql.includes("FROM Projects")) return [[]];
      throw new Error(`Unexpected query: ${sql}`);
    },
  });
  try {
    const res = response();
    await c.createBilling(
      {
        body: {
          clientId: "client-id",
          projectId: "project-from-another-client",
          periodStart: "2026-01-01",
          periodEnd: "2026-01-31",
          billingDate: "2026-02-01",
        },
        user: { sub: "user-id" },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /does not belong to this client/);
    assert.equal(rolledBack, true);
    assert.ok(queries.some(({ sql, params }) =>
      sql.includes("FROM Projects") && params[0] === "project-from-another-client" && params[1] === "client-id",
    ));
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("public submission locations returns distinct location names", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /SELECT DISTINCT Location AS location/);
    assert.match(sql, /FROM `ClientEnquiries`/);
    assert.match(sql, /ORDER BY Location/);
    return [[{ location: "India" }, { location: "Mumbai" }]];
  };
  try {
    let body;
    await c.listClientEnquiryLocations(
      {},
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.deepEqual(body, ["India", "Mumbai"]);
  } finally {
    pool.execute = original;
  }
});

test("safety slip list maps joined MySQL rows to the UI contract", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /s\.ApprovalStatus AS status/);
    assert.match(sql, /LEFT JOIN `PostRecords`/);
    assert.match(sql, /LEFT JOIN `Clients`/);
    return [[{
      id: "slip-id",
      employeeId: null,
      attachmentId: null,
      documentAvailable: 0,
      slipNumber: "SS-1",
      documentDate: "2026-12-23",
      status: "Pending",
      createdAt: "2026-12-23T00:00:00.000Z",
      createdByEmail: "test-admin@example.test",
      clientId: "client-id",
      title: "Safety post",
      details: null,
      clientName: "Client",
    }]];
  };
  try {
    let body;
    await c.listSafetySlips({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.equal(body[0].status, "Pending");
    assert.equal(body[0].slipNumber, "SS-1");
    assert.equal(body[0].clientName, "Client");
    assert.equal(body[0].documentAvailable, 0);
  } finally {
    pool.execute = original;
  }
});

test("current permissions returns the granted key list expected by the frontend", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /SELECT p\.`Key`, rp\.`Grant`/);
    assert.deepEqual(params, ["admin-user"]);
    return [[
      { Key: "SafetySlip.Create", Grant: "Yes" },
      { Key: "SafetySlip.Read", Grant: "Yes" },
      { Key: "SafetySlip.Read", Grant: "Yes" },
      { Key: "SafetySlip.Delete", Grant: "No" },
    ]];
  };
  try {
    let body;
    await c.currentPermissions(
      { user: { sub: "admin-user" } },
      { json(value) { body = value; } },
      error => { throw error; },
    );
    assert.deepEqual(body, {
      permissions: ["SafetySlip.Create", "SafetySlip.Read"],
    });
  } finally {
    pool.execute = original;
  }
});

test("performance sheet list includes camel-case employee and detail data", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql) => {
    callCount += 1;
    if (callCount === 1) {
      assert.match(sql, /e\.FullName AS employeeName/);
      return [[{
        id: "sheet-id",
        employeeId: "employee-id",
        employeeName: "Test Employee",
        clientId: null,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
        status: "Draft",
        managerComments: null,
      }]];
    }
    assert.match(sql, /FROM `PerformanceDetails`/);
    return [[{
      performanceSheetId: "sheet-id",
      parameterName: "Attendance",
      rating: "4.50",
      comments: null,
    }]];
  };
  try {
    let body;
    await c.listPerformanceSheets({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body[0].details, [{
      parameterName: "Attendance",
      rating: 4.5,
      comments: null,
    }]);
  } finally {
    pool.execute = original;
  }
});

test("performance sheet creation saves its header and criterion details atomically", async () => {
  const originalGetConnection = pool.getConnection;
  const calls = [];
  let committed = false;
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() { assert.fail("valid performance sheets should commit"); },
    release() {},
    async execute(sql, params = []) {
      if (sql.includes("FROM `Employees`")) return [[{ Id: "employee-1" }]];
      calls.push({ sql, params });
      return [{ affectedRows: 1 }];
    },
  };
  pool.getConnection = async () => connection;
  const details = [
    { parameterName: "Attendance", rating: 4, comments: "Punctual." },
    { parameterName: "Work Quality", rating: 4, comments: "Accurate work." },
    { parameterName: "Productivity", rating: 3, comments: null },
    { parameterName: "Discipline", rating: 4, comments: "Follows procedures." },
    { parameterName: "Communication", rating: 4, comments: "Clear updates." },
    { parameterName: "Task Completion", rating: 4, comments: "Meets deadlines." },
  ];
  try {
    const res = response();
    await c.createPerformanceSheet(
      {
        user: { sub: "admin-user" },
        body: {
          employeeId: "employee-1",
          clientId: null,
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          managerComments: "Sample data.",
          details,
        },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.status, "Draft");
    assert.equal(res.body.details.length, 6);
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /INSERT INTO `PerformanceSheets`/);
    assert.equal(calls[0].params[1], "employee-1");
    assert.equal(calls[0].params[6], "admin-user");
    assert.equal(Buffer.isBuffer(calls[0].params[7]), true);
    assert.equal(calls[0].params[7].length, 8);
    assert.match(calls[1].sql, /INSERT INTO `PerformanceDetails`/);
    assert.equal(calls[1].params.length, 30);
    assert.equal(committed, true);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("performance sheet creation rejects incomplete criteria before opening a transaction", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => {
    assert.fail("invalid performance data must not access the database");
  };
  try {
    const res = response();
    await c.createPerformanceSheet(
      {
        user: { sub: "admin-user" },
        body: {
          employeeId: "employee-1",
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          details: [{ parameterName: "Attendance", rating: 4 }],
        },
      },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /each performance criterion/);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral list maps reward fields into the expected nested contract", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /LEFT JOIN `ReferralRewards`/);
    return [[{
      id: "referral-id",
      referrerEmail: "test-admin@example.test",
      category: "Client",
      referredName: "New Client",
      referredContact: null,
      details: null,
      status: "Approved",
      submittedAt: "2026-12-23T00:00:00.000Z",
      reviewedAt: null,
      rewardId: "reward-id",
      rewardAmount: "125.00",
      rewardCurrencyCode: "INR",
      rewardStatus: "Approved",
      rewardApprovedAt: null,
      rewardPaidAt: null,
      rewardPaymentReference: null,
    }]];
  };
  try {
    let body;
    await c.listReferrals({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body[0].reward, {
      id: "reward-id",
      amount: 125,
      currencyCode: "INR",
      status: "Approved",
      approvedAt: null,
      paidAt: null,
      paymentReference: null,
    });

  } finally {
    pool.execute = original;
  }
});

test("invoice list applies client and date filters and returns payment balances", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql, params) => {
    callCount += 1;
    assert.match(sql, /i\.ClientId = \?/);
    assert.match(sql, /DATE\(i\.InvoiceDate\) >= \?/);
    assert.match(sql, /DATE\(i\.InvoiceDate\) <= \?/);
    if (callCount === 1) {
      assert.match(sql, /c\.CompanyName LIKE \?/);
      assert.deepEqual(params, [
        "%Acme%", "%Acme%", "Sent", "client-id", "2026-01-01", "2026-12-31",
      ]);
      return [[{ total: "1" }]];
    }
    assert.match(sql, /p\.PaidAmount/);
    assert.match(sql, /ORDER BY i\.TotalAmount DESC/);
    assert.deepEqual(params.slice(-2), [10, 0]);
    return [[{
      Id: "invoice-id",
      InvoiceNumber: "INV-001",
      ClientId: "client-id",
      ClientName: "Acme",
      BillingRecordId: "billing-id",
      BillingNumber: "BILL-001",
      InvoiceDate: "2026-06-01",
      DueDate: "2026-06-15",
      CurrencyCode: "INR",
      TotalAmount: "1250.00",
      PaidAmount: "250.00",
      Status: "Sent",
    }]];
  };
  try {
    let body;
    await c.listInvoices(
      { query: {
        search: "Acme", status: "Sent", clientId: "client-id",
        fromDate: "2026-01-01", toDate: "2026-12-31",
        sortBy: "amount-high", page: "1", pageSize: "10",
      } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.totalCount, 1);
    assert.equal(body.items[0].balanceAmount, 1000);
    assert.equal(body.items[0].billingNumber, "BILL-001");
  } finally {
    pool.execute = original;
  }
});

test("invoice list rejects invalid and reversed date filters", async () => {
  let statusCode = 0;
  let body;
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; },
  };
  await c.listInvoices({ query: { fromDate: "2026-02-30" } }, res, (error) => { throw error; });
  assert.equal(statusCode, 400);
  assert.match(body.error, /YYYY-MM-DD/);

  await c.listInvoices(
    { query: { fromDate: "2026-12-31", toDate: "2026-01-01" } },
    res,
    (error) => { throw error; },
  );
  assert.equal(statusCode, 400);
  assert.match(body.error, /later than to date/);
});

test("client applications expose the clientId expected by approval actions", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    if (sql.includes("COUNT(*)")) return [[{ total: 1 }]];
    assert.match(sql, /FROM `Clients`/);
    return [[{
      Id: "client-id",
      ClientCode: "CL-1",
      CompanyName: "Example Company",
      ContactPersonName: "Alex Example",
      MobileNumber: "1234567890",
      Email: "alex@example.test",
      CompanyAddress: "Mumbai",
      GstNumber: null,
      BusinessCategory: "Healthcare",
      RegistrationStatus: "Submitted",
      CreatedAt: "2026-12-23T00:00:00.000Z",
      AssignedReviewerUserId: null,
    }]];
  };
  try {
    let body;
    await c.listApplications(
      { query: {} },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.items[0].clientId, "client-id");
    assert.equal(body.items[0].registeredAt, "2026-12-23T00:00:00.000Z");
  } finally {
    pool.execute = original;
  }
});

test("client applications support column search, filters, sorting, and server pagination", async () => {
  const original = pool.execute;
  const calls = [];
  pool.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*)")) return [[{ total: 12 }]];
    return [[{
      Id: "client-id",
      ClientCode: "CL-1",
      CompanyName: "Example Company",
      ContactPersonName: "Alex Example",
      MobileNumber: "1234567890",
      Email: "alex@example.test",
      CompanyAddress: "Mumbai",
      GstNumber: null,
      BusinessCategory: "IT Services",
      RegistrationStatus: "Rejected",
      CreatedAt: "2026-01-10T00:00:00.000Z",
      AssignedReviewerUserId: null,
    }]];
  };
  try {
    const res = response();
    await c.listApplications(
      {
        query: {
          page: "2",
          pageSize: "5",
          search: "Acme",
          status: "Rejected,Inactive",
          businessCategory: "IT",
          registeredFrom: "2026-01-01",
          registeredTo: "2026-01-31",
          sortBy: "companyName",
          sortDescending: "false",
        },
      },
      res,
      error => { throw error; },
    );
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /c\.ClientCode LIKE \? OR c\.CompanyName LIKE \? OR c\.ContactPersonName LIKE \? OR c\.MobileNumber LIKE \? OR c\.Email LIKE \? OR c\.GstNumber LIKE \? OR c\.BusinessCategory LIKE \?/);
    assert.match(calls[0].sql, /c\.RegistrationStatus IN \(\?,\?\)/);
    assert.match(calls[0].sql, /DATE\(c\.CreatedAt\) >= \?/);
    assert.match(calls[0].sql, /DATE\(c\.CreatedAt\) <= \?/);
    const filters = [...Array(7).fill("%Acme%"), "%IT%", "Rejected", "Inactive", "2026-01-01", "2026-01-31"];
    assert.deepEqual(calls[0].params, filters);
    assert.match(calls[1].sql, /ORDER BY c\.CompanyName ASC, c\.Id ASC LIMIT \? OFFSET \?/);
    assert.deepEqual(calls[1].params, [...filters, 5, 5]);
    assert.equal(res.body.totalCount, 12);
    assert.equal(res.body.page, 2);
    assert.equal(res.body.pageSize, 5);
  } finally {
    pool.execute = original;
  }
});

test("client application details return the dialog contract and linked documents", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql, params) => {
    callCount += 1;
    assert.deepEqual(params, ["client-id"]);
    if (callCount === 1) {
      assert.match(sql, /c\.Id AS clientId/);
      assert.match(sql, /AS assignedReviewerName/);
      return [[{
        clientId: "client-id",
        clientCode: "CL-1",
        companyName: "Example Company",
        registrationStatus: "Submitted",
      }]];
    }
    assert.match(sql, /FROM `ClientDocuments` AS cd/);
    assert.match(sql, /fa\.OriginalFileName AS fileName/);
    return [[{
      attachmentId: "attachment-id",
      fileName: "registration.pdf",
      verificationStatus: "Pending",
    }]];
  };
  try {
    let body;
    await c.getClientApplication(
      { params: { clientId: "client-id" } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.clientId, "client-id");
    assert.equal(body.documents[0].attachmentId, "attachment-id");
  } finally {
    pool.execute = original;
  }
});

test("generic insert parameterizes fields", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /INSERT INTO `AspNetRoles`/);
    assert.deepEqual(params, ["Auditor", "auditor"]);
    return [{ insertId: 7 }];
  };
  try {
    let statusCode;
    let body;
    await c.insert("AspNetRoles")(
      { body: { Name: "Auditor", NormalizedName: "auditor" } },
      { status(code) { statusCode = code; return this; }, json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(statusCode, 201);
    assert.equal(body.id, 7);
  } finally {
    pool.execute = original;
  }
});

test("admin role create inserts identity fields and seeds permissions", async () => {
  const originalGetConnection = pool.getConnection;
  const calls = [];
  pool.getConnection = async () => ({
    beginTransaction: async () => calls.push(["begin"]),
    execute: async (sql, params) => {
      calls.push(["execute", sql, params]);
      return [{ affectedRows: 1 }];
    },
    commit: async () => calls.push(["commit"]),
    rollback: async () => calls.push(["rollback"]),
    release: () => calls.push(["release"]),
  });
  try {
    let statusCode;
    let body;
    await c.createAdminRole(
      { body: { name: " Auditor " } },
      { status(code) { statusCode = code; return this; }, json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(statusCode, 201);
    assert.equal(body.name, "Auditor");
    assert.equal(body.permissionCount, 0);
    assert.equal(calls[0][0], "begin");
    assert.match(calls[1][1], /AspNetRoles/);
    assert.equal(calls[1][2][1], "Auditor");
    assert.equal(calls[1][2][2], "AUDITOR");
    assert.match(calls[2][1], /RolePermissions/);
    assert.equal(calls[3][0], "commit");
    assert.equal(calls[4][0], "release");
  } finally {
    pool.getConnection = originalGetConnection;
  }
});
