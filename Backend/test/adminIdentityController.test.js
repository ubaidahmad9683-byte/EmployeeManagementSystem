const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const controller = require("../controllers/portedController");

test("admin user listing filters, sorts, paginates, and returns only safe user fields", async () => {
  const originalExecute = pool.execute;
  const calls = [];
  pool.execute = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*)")) return [[{ totalCount: 3 }]];
    if (sql.includes("SELECT u.Id AS id")) {
      return [[{
        id: "user-1",
        email: "admin@example.test",
        phoneNumber: null,
        isActive: 1,
        createdAt: "2026-12-23T00:00:00.000Z",
      }]];
    }
    return [[{ userId: "user-1", roleName: "HR" }]];
  };
  try {
    let body;
    await controller.listAdminUsers(
      {
        query: {
          page: "2",
          pageSize: "10",
          search: "ops",
          role: "HR",
          sortBy: "createdAt",
          sortDirection: "desc",
        },
      },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );

    assert.deepEqual(body, {
      items: [{
        id: "user-1",
        email: "admin@example.test",
        phoneNumber: null,
        isActive: true,
        createdAt: "2026-12-23T00:00:00.000Z",
        roles: ["HR"],
      }],
      page: 2,
      pageSize: 10,
      totalCount: 3,
    });
    assert.match(calls[1].sql, /ORDER BY u\.CreatedAt DESC, u\.Id/);
    assert.match(calls[1].sql, /LIMIT \? OFFSET \?/);
    assert.doesNotMatch(calls[1].sql, /PasswordHash|SecurityStamp/);
    assert.deepEqual(calls[1].params, ["%ops%", "%ops%", "HR", 10, 10]);
    assert.deepEqual(calls[2].params, ["user-1"]);
  } finally {
    pool.execute = originalExecute;
  }
});

test("admin role listing reports built-in status and numeric counts", async () => {
  const originalExecute = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /COUNT\(DISTINCT ur\.UserId\) AS assignedUserCount/);
    assert.match(sql, /rp\.`Grant` <> 'No'/);
    return [[
      { id: "role-1", name: "Super Admin", assignedUserCount: "1", permissionCount: "22" },
      { id: "role-2", name: "Auditor", assignedUserCount: "0", permissionCount: "0" },
    ]];
  };
  try {
    let body;
    await controller.listAdminRoles({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body, [
      {
        id: "role-1",
        name: "Super Admin",
        assignedUserCount: 1,
        permissionCount: 22,
        isBuiltIn: true,
      },
      {
        id: "role-2",
        name: "Auditor",
        assignedUserCount: 0,
        permissionCount: 0,
        isBuiltIn: false,
      },
    ]);
  } finally {
    pool.execute = originalExecute;
  }
});

test("permission matrix returns definitions, grant choices, and role grants", async () => {
  const originalExecute = pool.execute;
  let callCount = 0;
  pool.execute = async (sql) => {
    callCount += 1;
    if (callCount === 1) {
      assert.match(sql, /Description AS description/);
      return [[
        { id: "permission-1", permission: "Users.Read", description: "View users" },
        { id: "permission-2", permission: "Employees.Read", description: "View employees" },
      ]];
    }
    assert.match(sql, /INNER JOIN `RolePermissions`/);
    return [[
      { role: "Super Admin", permission: "Users.Read", grantValue: "Yes" },
      { role: "HR", permission: "Employees.Read", grantValue: "Own" },
      { role: "Super Admin", permission: "Employees.Read", grantValue: "Assigned" },
      { role: "Client", permission: "Employees.Read", grantValue: "No" },
    ]];
  };
  try {
    let body;
    await controller.permissionMatrix({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body, {
      definitions: [
        {
          key: "Users.Read",
          description: "View users",
          allowedGrants: ["No", "Yes"],
        },
        {
          key: "Employees.Read",
          description: "View employees",
          allowedGrants: ["No", "Yes", "Assigned", "Own"],
        },
      ],
      grants: [
        { role: "Super Admin", permission: "Users.Read", grant: "Yes" },
        { role: "HR", permission: "Employees.Read", grant: "Own" },
        { role: "Super Admin", permission: "Employees.Read", grant: "Assigned" },
        { role: "Client", permission: "Employees.Read", grant: "No" },
      ],
    });
  } finally {
    pool.execute = originalExecute;
  }
});
