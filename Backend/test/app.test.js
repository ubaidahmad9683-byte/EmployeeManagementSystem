const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../app");

test("root route serves the frontend index", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  assert.match(await response.text(), /<app-root><\/app-root>/);
});

test("same-origin API requests pass while unlisted cross-origin requests are rejected", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const sameOriginResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: baseUrl },
  });
  assert.equal(sameOriginResponse.status, 200);
  assert.deepEqual(await sameOriginResponse.json(), { status: "ok" });

  const blockedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://unlisted.example" },
  });
  assert.equal(blockedResponse.status, 403);
  assert.deepEqual(await blockedResponse.json(), { error: "Origin is not allowed" });
});
