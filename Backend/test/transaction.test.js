const test = require("node:test");
const assert = require("node:assert/strict");
const { withTransaction } = require("../utils/transaction");

test("transaction commits and releases its connection after success", async () => {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push("begin"),
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  };
  const result = await withTransaction({ getConnection: async () => connection }, async () => "saved");

  assert.equal(result, "saved");
  assert.deepEqual(calls, ["begin", "commit", "release"]);
});

test("transaction surfaces the operation and rollback errors", async () => {
  const operationError = new Error("write failed");
  const rollbackError = new Error("rollback failed");
  const calls = [];
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const connection = {
      beginTransaction: async () => calls.push("begin"),
      commit: async () => calls.push("commit"),
      rollback: async () => {
        calls.push("rollback");
        throw rollbackError;
      },
      release: () => calls.push("release"),
    };

    await assert.rejects(
      withTransaction({ getConnection: async () => connection }, async () => {
        throw operationError;
      }, "test operation"),
      error => {
        assert.ok(error instanceof AggregateError);
        assert.equal(error.cause, operationError);
        assert.deepEqual(error.errors, [operationError, rollbackError]);
        return true;
      },
    );
    assert.deepEqual(calls, ["begin", "rollback", "release"]);
  } finally {
    console.error = originalConsoleError;
  }
});
