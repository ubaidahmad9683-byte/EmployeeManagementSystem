const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const database = require("../config/database");
const auth = require("../controllers/authController");
const clientAuth = require("../controllers/clientAuthController");

function makeIdentityV3Hash(password, prf = 2, iterations = 10000) {
  const salt = Buffer.from("0123456789abcdef");
  const digest = new Map([[0, "sha1"], [1, "sha256"], [2, "sha512"]]).get(prf);
  const subkey = crypto.pbkdf2Sync(password, salt, iterations, 32, digest);
  const header = Buffer.alloc(13);
  header[0] = 1;
  header.writeUInt32BE(prf, 1);
  header.writeUInt32BE(iterations, 5);
  header.writeUInt32BE(salt.length, 9);
  return Buffer.concat([header, salt, subkey]).toString("base64");
}

function makeResponse() {
  return {
    statusCode: undefined,
    body: undefined,
    cookies: [],
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    cookie(...value) { this.cookies.push(value); return this; },
    clearCookie(...value) { this.cookies.push(value); return this; },
    end() { return this; },
  };
}

test("ASP.NET Identity v3 password hashes verify supported PRFs", async () => {
  for (const prf of [0, 1, 2]) {
    const hash = makeIdentityV3Hash("correct horse battery staple", prf);
    assert.equal(await auth.verifyAspNetPasswordHash("correct horse battery staple", hash), true);
    assert.equal(await auth.verifyAspNetPasswordHash("incorrect", hash), false);
  }
});

test("ASP.NET Identity v2 password hashes verify", async () => {
  const salt = Buffer.from("0123456789abcdef");
  const subkey = crypto.pbkdf2Sync("legacy password", salt, 1000, 32, "sha1");
  const hash = Buffer.concat([Buffer.from([0]), salt, subkey]).toString("base64");
  assert.equal(await auth.verifyAspNetPasswordHash("legacy password", hash), true);
  assert.equal(await auth.verifyAspNetPasswordHash("incorrect", hash), false);
});

test("login returns ASP.NET validation problem details for missing credentials", async () => {
  const response = makeResponse();
  let statusCode;
  await auth.login({ body: {}, path: "/api/v1/auth/login" }, response, (error) => { throw error; });
  statusCode = response.statusCode;
  assert.equal(statusCode, 400);
  assert.equal(response.body.title, "One or more validation errors occurred.");
  assert.deepEqual(Object.keys(response.body.errors).sort(), ["Email", "Password"]);
});

test("login verifies an ASP.NET account and stores a compatible refresh token", async () => {
  const originalQuery = database.query;
  const originalGetConnection = database.getConnection;
  const originalSecret = process.env.JWT_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;
  const password = "UnitTestOnly!2026";
  const passwordHash = makeIdentityV3Hash(password, 2, 10000);
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const statements = [];
  database.query = async (statement, parameters) => {
    statements.push({ statement, parameters });
    if (statement.includes("FROM `AspNetUsers`")) {
      return [[{
          Id: userId,
          Email: "test-admin@example.test",
          NormalizedEmail: "TEST-ADMIN@EXAMPLE.TEST",
          PasswordHash: passwordHash,
          IsActive: true,
          FirstTimeLogin: false,
          MustChangePassword: false,
          ClientAccountStatus: null,
          TemporaryPasswordExpiresAt: null,
          SecurityStamp: "security-stamp",
          LockoutEnabled: true,
          LockoutEnd: null,
          AccessFailedCount: 0,
        }]];
    }
    return [[{ Name: "Super Admin" }]];
  };
  database.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (statement, parameters) => {
      statements.push({ statement, parameters });
      return [{ affectedRows: 1 }];
    },
  });
  process.env.JWT_SECRET = "test-signing-key-that-is-at-least-thirty-two-bytes";
  process.env.NODE_ENV = "development";

  try {
    const response = makeResponse();
    await auth.login(
      { body: { email: "test-admin@example.test", password }, path: "/api/v1/auth/login" },
      response,
      (error) => { throw error; },
    );

    assert.equal(response.statusCode, undefined);
    assert.equal(response.body.roles[0], "Super Admin");
    assert.equal(response.body.requiresPasswordSetup, false);
    assert.equal(response.body.setupToken, null);
    assert.ok(response.body.accessToken);
    assert.equal(response.cookies[0][0], "erp.refresh");
    assert.match(response.cookies[0][1], /^[0-9a-f]{32}\.[A-Za-z0-9_-]{80,}$/);
    assert.ok(statements.some(({ statement }) => statement.includes("INSERT INTO `AspNetUserTokens`")));
    assert.ok(statements.some(({ statement }) => statement.includes("LoginSucceeded")));
    assert.deepEqual(statements[0].parameters, ["TEST-ADMIN@EXAMPLE.TEST"]);
  } finally {
    database.query = originalQuery;
    database.getConnection = originalGetConnection;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
});

test("refresh validates the ASP.NET token format and rotates it transactionally", async () => {
  const originalQuery = database.query;
  const originalGetConnection = database.getConnection;
  const originalSecret = process.env.JWT_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;
  const secret = Buffer.alloc(64, 7).toString("base64url");
  const oldTokenId = "6a0ad3ad9a474be288d076e676495105";
  const oldToken = `${oldTokenId}.${secret}`;
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const storedValue = [
    crypto.createHash("sha256").update(secret, "utf8").digest("hex").toUpperCase(),
    Math.floor((Date.now() + 60 * 60 * 1000) / 1000),
    "security-stamp",
  ].join("|");
  const statements = [];
  database.query = async () => { throw new Error("refresh should use one transaction"); };
  database.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (statement, parameters) => {
      statements.push({ statement, parameters });
      if (statement.includes("FROM `AspNetUserTokens` AS t")) {
        return [[{
            UserId: userId,
            Value: storedValue,
            Id: userId,
            Email: "test-admin@example.test",
            IsActive: true,
            ClientAccountStatus: null,
            FirstTimeLogin: false,
            MustChangePassword: false,
            SecurityStamp: "security-stamp",
            LockoutEnabled: true,
            LockoutEnd: null,
            TemporaryPasswordExpiresAt: null,
          }]];
      }
      if (statement.includes("AspNetUserRoles")) {
        return [[{ Name: "Super Admin" }]];
      }
      if (statement.startsWith("DELETE")) return [{ affectedRows: 1 }];
      return [{ affectedRows: 1 }];
    },
  });
  process.env.JWT_SECRET = "test-signing-key-that-is-at-least-thirty-two-bytes";
  process.env.NODE_ENV = "development";

  try {
    const response = makeResponse();
    await auth.refresh(
      { headers: { cookie: `erp.refresh=${oldToken}` }, path: "/api/v1/auth/refresh" },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, undefined);
    assert.ok(response.body.accessToken);
    assert.deepEqual(response.body.roles, ["Super Admin"]);
    assert.equal(response.body.requiresPasswordSetup, false);
    assert.notEqual(response.cookies[0][1], oldToken);
    assert.ok(statements.some(({ statement }) => statement.startsWith("DELETE")));
    assert.ok(statements.some(({ statement }) => statement.includes("RefreshSucceeded")));
  } finally {
    database.query = originalQuery;
    database.getConnection = originalGetConnection;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
});

test("password reset endpoints fail explicitly instead of using the MySQL schema", () => {
  const response = makeResponse();
  auth.requestPasswordReset({ path: "/api/v1/auth/password-reset/request" }, response);
  assert.equal(response.statusCode, 503);
  assert.match(response.body.title, /not available/i);

  const completion = makeResponse();
  auth.completePasswordReset({ path: "/api/v1/auth/password-reset/complete" }, completion);
  assert.equal(completion.statusCode, 503);
  assert.match(completion.body.title, /not available/i);
});

test("client reset and OTP placeholders never report successful delivery", () => {
  const originalSmtpHost = process.env.SMTP_HOST;
  process.env.SMTP_HOST = "smtp.example.test";
  try {
    const reset = makeResponse();
    clientAuth.forgotPassword({ path: "/forgot-password" }, reset);
    assert.equal(reset.statusCode, 503);

    const otp = makeResponse();
    clientAuth.notImplemented({ path: "/send-setup-otp" }, otp);
    assert.equal(otp.statusCode, 503);
    assert.match(otp.body.detail, /not been migrated/i);
  } finally {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
  }
});
