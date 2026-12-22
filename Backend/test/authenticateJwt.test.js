const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const database = require("../config/database");
const authenticateJwt = require("../middleware/authenticateJwt");
const authenticateClientSetup = require("../middleware/authenticateClientSetup");

const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";

function makeRequest(secret, overrides = {}) {
  const token = jwt.sign(
    {
      sub: userId,
      security_stamp: "security-stamp",
      role: ["Super Admin"],
      ...overrides,
    },
    secret,
    {
      algorithm: "HS256",
      issuer: "ERP",
      audience: "ERP.Client",
      expiresIn: "5m",
    },
  );
  return {
    user: undefined,
    get(name) {
      return name.toLowerCase() === "authorization" ? `Bearer ${token}` : undefined;
    },
  };
}

function makeResponse() {
  return {
    statusCode: undefined,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

function makeSetupRequest(secret, overrides = {}) {
  const token = jwt.sign(
    {
      sub: userId,
      security_stamp: "security-stamp",
      purpose: "client-password-setup",
      ...overrides,
    },
    secret,
    {
      algorithm: "HS256",
      issuer: "ERP",
      audience: "ERP.Client",
      expiresIn: "5m",
    },
  );
  return {
    user: undefined,
    get(name) {
      return name.toLowerCase() === "authorization" ? `Bearer ${token}` : undefined;
    },
  };
}

test("JWT middleware checks the current user security stamp and roles", async () => {
  const originalQuery = database.query;
  const originalSecret = process.env.JWT_SECRET;
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  process.env.JWT_SECRET = secret;
  database.query = async (statement) => {
    if (statement.includes("AspNetUsers")) {
      return [[{ Id: userId, IsActive: true, SecurityStamp: "security-stamp" }]];
    }
    return [[{ Name: "Super Admin" }]];
  };

  try {
    const req = makeRequest(secret);
    const res = makeResponse();
    let nextCalled = false;
    await authenticateJwt(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.user.sub, userId);
    assert.equal(res.statusCode, undefined);
  } finally {
    database.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("JWT middleware rejects stale security stamps and changed roles", async () => {
  const originalQuery = database.query;
  const originalSecret = process.env.JWT_SECRET;
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  process.env.JWT_SECRET = secret;

  try {
    database.query = async (statement) => {
      if (statement.includes("AspNetUsers")) {
        return [[{ Id: userId, IsActive: true, SecurityStamp: "new-stamp" }]];
      }
      return [[{ Name: "Super Admin" }]];
    };
    let response = makeResponse();
    await authenticateJwt(makeRequest(secret), response, () => assert.fail("next should not run"));
    assert.equal(response.statusCode, 401);

    database.query = async (statement) => {
      if (statement.includes("AspNetUsers")) {
        return [[{ Id: userId, IsActive: true, SecurityStamp: "security-stamp" }]];
      }
      return [[{ Name: "Administrator" }]];
    };
    response = makeResponse();
    await authenticateJwt(makeRequest(secret), response, () => assert.fail("next should not run"));
    assert.equal(response.statusCode, 401);
  } finally {
    database.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("JWT middleware rejects restricted setup tokens on ordinary routes", async () => {
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = secret;
  try {
    const response = makeResponse();
    await authenticateJwt(
      makeRequest(secret, { purpose: "client-password-setup" }),
      response,
      () => assert.fail("next should not run"),
    );
    assert.equal(response.statusCode, 401);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("setup-token middleware accepts only eligible first-login client accounts", async () => {
  const originalQuery = database.query;
  const originalSecret = process.env.JWT_SECRET;
  const secret = "test-signing-key-that-is-at-least-thirty-two-bytes";
  process.env.JWT_SECRET = secret;
  database.query = async () => [[{
    Id: userId,
    SecurityStamp: "security-stamp",
    IsActive: true,
    ClientAccountStatus: "ApprovedPasswordSetupPending",
    FirstTimeLogin: true,
    MustChangePassword: true,
    TemporaryPasswordExpiresAt: new Date(Date.now() + 60 * 1000),
  }]];

  try {
    const request = makeSetupRequest(secret);
    const response = makeResponse();
    let nextCalled = false;
    await authenticateClientSetup(request, response, (error) => {
      if (error) throw error;
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(request.user.purpose, "client-password-setup");
    assert.equal(response.statusCode, undefined);

    const ordinaryToken = makeResponse();
    await authenticateClientSetup(
      makeRequest(secret),
      ordinaryToken,
      () => assert.fail("an ordinary access token must not authorize setup"),
    );
    assert.equal(ordinaryToken.statusCode, 401);
  } finally {
    database.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});
