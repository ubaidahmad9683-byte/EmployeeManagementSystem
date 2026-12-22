const test = require("node:test");
const assert = require("node:assert/strict");
const createRateLimiter = require("../middleware/rateLimiter");

function makeRequest(ip, path = "/api/v1/auth/login") {
  return { ip, path, originalUrl: path };
}

function makeResponse() {
  return {
    statusCode: undefined,
    body: undefined,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test("rate limiter enforces fixed per-IP windows and allows requests after expiry", () => {
  let now = 1000;
  const limit = createRateLimiter({ limit: 1, windowMs: 60000, clock: () => now });
  let nextCalled = false;
  limit(makeRequest("127.0.0.1"), makeResponse(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  const limited = makeResponse();
  limit(makeRequest("127.0.0.1"), limited, () => assert.fail("request should be limited"));
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.body.title, "Too many requests.");
  assert.equal(limited.headers["Retry-After"], "60");

  let otherIpPassed = false;
  limit(makeRequest("127.0.0.2"), makeResponse(), () => { otherIpPassed = true; });
  assert.equal(otherIpPassed, true);

  now += 60000;
  let expiredWindowPassed = false;
  limit(makeRequest("127.0.0.1"), makeResponse(), () => { expiredWindowPassed = true; });
  assert.equal(expiredWindowPassed, true);
});
