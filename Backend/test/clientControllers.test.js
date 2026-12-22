const test = require("node:test");
const assert = require("node:assert/strict");
const notificationsModule = require("../controllers/notificationsController");

function createResponse() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send() { this.sent = true; return this; },
  };
}

test("notifications getRecent uses parameterized MySQL query and compatible fields", async () => {
  const db = {
    async query(statement, parameters) {
      assert.match(statement, /LIMIT \?/);
      assert.match(statement, /FROM `Notifications`/);
      assert.deepEqual(parameters, ["00000000-0000-0000-0000-000000000001", 10]);
      return [[{
          id: "00000000-0000-0000-0000-000000000002",
          type: "Info",
          title: "Test",
          message: "Message",
          targetUrl: "/target",
          createdAt: new Date("2025-01-01T00:00:00Z"),
          readAt: null,
        }]];
    },
  };
  const controller = notificationsModule.createNotificationsController(db);
  const res = createResponse();

  await controller.getRecent(
    { user: { sub: "00000000-0000-0000-0000-000000000001" }, query: {} },
    res,
    (error) => { throw error; },
  );

  assert.equal(res.body[0].id, "00000000-0000-0000-0000-000000000002");
  assert.equal(res.body[0].targetUrl, "/target");
  assert.equal(res.body[0].createdAt.toISOString(), "2025-01-01T00:00:00.000Z");
});

test("notifications getRecent validates take using the API range", async () => {
  const controller = notificationsModule.createNotificationsController({
    async query() { throw new Error("Database should not be queried"); },
  });
  const res = createResponse();

  await controller.getRecent(
    { user: { sub: "00000000-0000-0000-0000-000000000001" }, query: { take: "51" } },
    res,
    (error) => { throw error; },
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.errors.take[0], "The field take must be between 1 and 50.");
});

test("notifications markAsRead scopes updates to the owner and returns problem details on miss", async () => {
  const db = {
    async query(statement, parameters) {
      if (statement.startsWith("UPDATE")) {
        assert.match(statement, /WHERE `Id` = \? AND `UserId` = \?/);
        assert.deepEqual(parameters, [
          "00000000-0000-0000-0000-000000000002",
          "00000000-0000-0000-0000-000000000001",
        ]);
        return [{ affectedRows: 0 }];
      }
      return [[]];
    },
  };
  const controller = notificationsModule.createNotificationsController(db);
  const res = createResponse();

  await controller.markAsRead(
    {
      user: { sub: "00000000-0000-0000-0000-000000000001" },
      params: { notificationId: "00000000-0000-0000-0000-000000000002" },
      originalUrl: "/api/v1/notifications/00000000-0000-0000-0000-000000000002/read",
    },
    res,
    (error) => { throw error; },
  );

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.title, "Notification not found.");
  assert.equal(res.body.instance, "/api/v1/notifications/00000000-0000-0000-0000-000000000002/read");
});

test("notifications markAsRead succeeds idempotently for an already-read notification", async () => {
  let queryCount = 0;
  const controller = notificationsModule.createNotificationsController({
    async query() {
      queryCount += 1;
      return queryCount === 1 ? [{ affectedRows: 0 }] : [[{ 1: 1 }]];
    },
  });
  const res = createResponse();

  await controller.markAsRead(
    {
      user: { sub: "00000000-0000-0000-0000-000000000001" },
      params: { notificationId: "00000000-0000-0000-0000-000000000002" },
      originalUrl: "/api/v1/notifications/00000000-0000-0000-0000-000000000002/read",
    },
    res,
    (error) => { throw error; },
  );

  assert.equal(res.statusCode, 204);
});

test("client controller router preserves requested route prefixes", () => {
  const router = require("../routes/clientControllers");
  const paths = router.stack
    .flatMap((layer) => layer.route ? Object.keys(layer.route.methods).map((method) => `${method.toUpperCase()} ${layer.route.path}`) : []);
  assert(paths.includes("POST /v1/client-enquiries"));
  assert(paths.includes("POST /v1/notifications/:notificationId/read"));
  assert(paths.includes("GET /v1/notifications"));
  assert(paths.includes("GET /v1/clients/profile"));
});
