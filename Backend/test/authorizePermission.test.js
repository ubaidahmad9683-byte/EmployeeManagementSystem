const test = require("node:test");
const assert = require("node:assert/strict");
const authorizePermission = require("../middleware/authorizePermission");

function createResponse() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    send() { this.sent = true; return this; },
  };
}

test("permission middleware checks database grants for each token role", async () => {
  let nextCalled = false;
  const db = {
    async query(statement, parameters) {
      assert.match(statement, /rp\.`Grant` <> 'No'/);
      assert.deepEqual(parameters, ["Client", "Reviewer", "Notification.Read"]);
      return [[{ allowed: 1 }]];
    },
  };
  const middleware = authorizePermission("Notification.Read", "Any", db);

  await middleware(
    { user: { role: ["Client", "Reviewer"] } },
    createResponse(),
    () => { nextCalled = true; },
  );

  assert.equal(nextCalled, true);
});

test("permission middleware requires an unscoped grant for All policies", async () => {
  let nextCalled = false;
  let response;
  const db = {
    async query(statement) {
      assert.match(statement, /rp\.`Grant` = 'Yes'/);
      return [[]];
    },
  };
  const middleware = authorizePermission("Notification.Read", "All", db);

  response = createResponse();
  await middleware(
    { user: { role: "Client" } },
    response,
    () => { nextCalled = true; },
  );

  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);
});

test("permission middleware accepts any of several granted permissions", async () => {
  let nextCalled = false;
  const db = {
    async query(statement, parameters) {
      assert.match(statement, /`p`\.`Key` IN \(\?, \?\)/);
      assert.deepEqual(parameters, ["Admin", "SafetySlip.Create", "SafetySlip.Update"]);
      return [[{ allowed: 1 }]];
    },
  };
  await authorizePermission(
    ["SafetySlip.Create", "SafetySlip.Update"],
    "All",
    db,
  )(
    { user: { role: "Admin" } },
    createResponse(),
    () => { nextCalled = true; },
  );
  assert.equal(nextCalled, true);
});

test("permission middleware denies tokens without roles", async () => {
  let queryCalled = false;
  const response = createResponse();
  const middleware = authorizePermission("Notification.Read", "Any", {
    async query() { queryCalled = true; },
  });

  await middleware({ user: {} }, response, () => assert.fail("next should not be called"));

  assert.equal(response.statusCode, 403);
  assert.equal(queryCalled, false);
});
