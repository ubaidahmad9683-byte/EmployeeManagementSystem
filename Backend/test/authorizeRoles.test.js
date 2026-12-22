const test = require("node:test");
const assert = require("node:assert/strict");
const authorizeRoles = require("../middleware/authorizeRoles");

function response() {
  return {
    statusCode: undefined,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test("role authorization accepts the JWT role claim and role arrays", () => {
  const middleware = authorizeRoles("Super Admin");
  for (const user of [{ role: "Super Admin" }, { roles: ["Employee", "Super Admin"] }]) {
    const res = response();
    let nextCalled = false;
    middleware({ user }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, undefined);
  }
});

test("role authorization rejects users without an allowed role", () => {
  const res = response();
  authorizeRoles("Super Admin")({ user: { role: "Employee" } }, res, () => {
    assert.fail("next should not run");
  });
  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: "Forbidden" });
});
