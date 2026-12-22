const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcrypt");
const database = require("../config/database");
const auth = require("../controllers/authController");
const clientAuth = require("../controllers/clientAuthController");
const clientAuthenticationService = require("../services/clientAuthenticationService");
const brevoSmsSender = require("../services/brevoSmsSender");
const smtpMailer = require("../services/smtpMailer");
const passwordResetEmailSender = require("../services/passwordResetEmailSender");
const UUID_PATTERN_FOR_TEST =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

test("password reset request does not disclose unknown accounts", async () => {
  const originalQuery = database.query;
  const originalConfigured = passwordResetEmailSender.isConfigured;
  const originalSend = passwordResetEmailSender.sendPasswordResetEmail;
  let sent = false;
  database.query = async () => [[]];
  passwordResetEmailSender.isConfigured = () => true;
  passwordResetEmailSender.sendPasswordResetEmail = async () => { sent = true; };

  try {
    const response = makeResponse();
    await auth.requestPasswordReset(
      { body: { email: "missing@example.test" }, path: "/api/v1/auth/password-reset/request" },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, undefined);
    assert.deepEqual(response.body, {
      message: "If an active account matches this email, a password reset link will be sent.",
    });
    assert.equal(sent, false);
  } finally {
    database.query = originalQuery;
    passwordResetEmailSender.isConfigured = originalConfigured;
    passwordResetEmailSender.sendPasswordResetEmail = originalSend;
  }
});

test("password reset stores only a token hash and sends a one-time link", async () => {
  const originalQuery = database.query;
  const originalGetConnection = database.getConnection;
  const originalConfigured = passwordResetEmailSender.isConfigured;
  const originalSend = passwordResetEmailSender.sendPasswordResetEmail;
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const statements = [];
  let sentEmail;
  database.query = async () => [[{
    Id: userId,
    Email: "test-admin@example.test",
    SecurityStamp: "test-security-stamp",
  }]];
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
  passwordResetEmailSender.isConfigured = () => true;
  passwordResetEmailSender.sendPasswordResetEmail = async (email, token) => {
    sentEmail = { email, token };
  };

  try {
    const response = makeResponse();
    await auth.requestPasswordReset(
      { body: { email: "test-admin@example.test" }, path: "/api/v1/auth/password-reset/request" },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, undefined);
    assert.equal(sentEmail.email, "test-admin@example.test");
    const [tokenId, secret] = sentEmail.token.split(".");
    assert.match(tokenId, /^[0-9a-f]{32}$/);
    assert.match(secret, /^[A-Za-z0-9_-]{43}$/);
    const tokenInsert = statements.find(({ statement }) => statement.startsWith("INSERT INTO"));
    assert.equal(tokenInsert.parameters[2], tokenId);
    assert.equal(tokenInsert.parameters[3].split("|")[0],
      crypto.createHash("sha256").update(secret).digest("hex").toUpperCase());
    assert.ok(!tokenInsert.parameters[3].includes(secret));
  } finally {
    database.query = originalQuery;
    database.getConnection = originalGetConnection;
    passwordResetEmailSender.isConfigured = originalConfigured;
    passwordResetEmailSender.sendPasswordResetEmail = originalSend;
  }
});

test("password reset consumes its token and writes an ASP.NET Identity hash", async () => {
  const originalGetConnection = database.getConnection;
  const tokenId = "6a0ad3ad9a474be288d076e676495105";
  const secret = Buffer.alloc(32, 9).toString("base64url");
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const storedValue = [
    crypto.createHash("sha256").update(secret).digest("hex").toUpperCase(),
    Math.floor((Date.now() + 60 * 60 * 1000) / 1000),
    "test-security-stamp",
  ].join("|");
  const statements = [];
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
          SecurityStamp: "test-security-stamp",
          IsActive: true,
          EmailConfirmed: false,
        }]];
      }
      return [{ affectedRows: 1 }];
    },
  });

  try {
    const response = makeResponse();
    await auth.completePasswordReset(
      {
        body: {
          email: "test-admin@example.test",
          token: `${tokenId}.${secret}`,
          newPassword: "NewPassword!2026",
        },
        path: "/api/v1/auth/password-reset/complete",
      },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 204);
    const update = statements.find(({ statement }) => statement.startsWith("UPDATE `AspNetUsers`"));
    assert.ok(update);
    assert.equal(await auth.verifyAspNetPasswordHash("NewPassword!2026", update.parameters[0]), true);
    assert.ok(statements.some(({ statement }) => statement.includes("PasswordResetCompleted")));
    assert.ok(statements.some(({ statement }) => statement.includes("DELETE FROM `AspNetUserTokens`")));
  } finally {
    database.getConnection = originalGetConnection;
  }
});

test("client password reset preserves the generic response for unknown accounts", async () => {
  const originalQuery = database.query;
  database.query = async () => [[]];
  try {
    const response = makeResponse();
    await clientAuth.forgotPassword(
      { body: { identifier: "missing@example.test" }, path: "/api/v1/client-auth/forgot-password" },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 202);
    assert.match(response.body.message, /If an approved client account matches/i);
    assert.match(response.body.flowId, /^[0-9a-f-]{36}$/i);
  } finally {
    database.query = originalQuery;
  }
});

test("client setup OTP verifies both channels and stores an ASP.NET-compatible password", async () => {
  const originalGetConnection = database.getConnection;
  const originalSmtpConfigured = smtpMailer.isConfigured;
  const originalSendMessage = smtpMailer.sendMessage;
  const originalSmsConfigured = brevoSmsSender.isConfigured;
  const originalSendOtp = brevoSmsSender.sendOtp;
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const account = {
    Id: userId,
    Email: "client@example.test",
    IsActive: true,
    ClientAccountStatus: "ApprovedPasswordSetupPending",
    FirstTimeLogin: true,
    MustChangePassword: true,
    TemporaryPasswordExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    SecurityStamp: "client-security-stamp",
    LockoutEnabled: true,
    LockoutEnd: null,
    AccessFailedCount: 0,
    MobileNumber: "+15551234567",
  };
  let challenge;
  let emailOtp;
  let mobileOtp;
  let savedPasswordHash;

  database.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (statement, parameters) => {
      if (statement.includes("FROM `AspNetUsers` AS u")) return [[account]];
      if (statement.startsWith("SELECT * FROM `ClientAuthChallenges`")) {
        if (statement.includes("WHERE `UserId` = ?")) {
          return [challenge ? [challenge] : []];
        }
        return [challenge && challenge.Id === parameters[0] ? [challenge] : []];
      }
      if (statement.startsWith("INSERT INTO `ClientAuthChallenges`")) {
        challenge = {
          Id: parameters[0],
          UserId: parameters[1],
          Purpose: parameters[2],
          ConsumedAt: null,
          FailedAttempts: 0,
        };
        return [{ affectedRows: 1 }];
      }
      if (
        statement.startsWith("UPDATE `ClientAuthChallenges`") &&
        statement.includes("SET `EmailOtpHash` = ?, `MobileOtpHash` = ?")
      ) {
        [
          challenge.EmailOtpHash,
          challenge.MobileOtpHash,
          challenge.ExpiresAt,
          challenge.LastSentAt,
          challenge.ResendAvailableAt,
        ] = parameters;
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("UPDATE `ClientAuthChallenges`") &&
        statement.includes("SET `EmailVerifiedAt` = ?")) {
        challenge.EmailVerifiedAt = parameters[0];
        challenge.MobileVerifiedAt = parameters[1];
        challenge.ResetTokenHash = parameters[2];
        challenge.ResetTokenExpiresAt = parameters[3];
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("UPDATE `AspNetUsers`") && statement.includes("`PasswordHash`")) {
        savedPasswordHash = parameters[0];
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("SELECT `Id` FROM `ClientAuthChallenges`")) {
        return [[challenge && !challenge.ConsumedAt ? { Id: challenge.Id } : null].filter(Boolean)];
      }
      if (statement.startsWith("UPDATE `ClientAuthChallenges`") &&
        statement.includes("SET `EmailOtpHash` = NULL")) {
        challenge.ConsumedAt = parameters[0];
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 1 }];
    },
  });
  smtpMailer.isConfigured = () => true;
  smtpMailer.sendMessage = async (_recipient, _subject, text) => {
    emailOtp = text.match(/\b[0-9]{6}\b/)?.[0];
  };
  brevoSmsSender.isConfigured = () => true;
  brevoSmsSender.sendOtp = async (_recipient, otp) => { mobileOtp = otp; };

  try {
    const setup = await clientAuthenticationService.sendSetupOtp(userId);
    assert.match(setup.flowId, UUID_PATTERN_FOR_TEST);
    assert.equal(setup.maskedEmail, "cl***@example.test");
    assert.equal(setup.maskedMobile, "***67");
    assert.match(emailOtp, /^[0-9]{6}$/);
    assert.match(mobileOtp, /^[0-9]{6}$/);
    assert.equal(await require("bcrypt").compare(emailOtp, challenge.EmailOtpHash), true);
    assert.equal(await require("bcrypt").compare(mobileOtp, challenge.MobileOtpHash), true);

    const verification = await clientAuthenticationService.verifySetupOtp(userId, {
      flowId: setup.flowId,
      emailOtp,
      mobileOtp,
    });
    assert.equal(verification.verified, true);

    await clientAuthenticationService.setSetupPassword(userId, {
      flowId: setup.flowId,
      newPassword: "ClientPassword!2026",
      confirmNewPassword: "ClientPassword!2026",
    });
    assert.equal(
      await auth.verifyAspNetPasswordHash("ClientPassword!2026", savedPasswordHash),
      true,
    );
    assert.ok(challenge.ConsumedAt);
  } finally {
    database.getConnection = originalGetConnection;
    smtpMailer.isConfigured = originalSmtpConfigured;
    smtpMailer.sendMessage = originalSendMessage;
    brevoSmsSender.isConfigured = originalSmsConfigured;
    brevoSmsSender.sendOtp = originalSendOtp;
  }
});

test("client password reset issues a hashed one-time token and rejects token reuse", async () => {
  const originalGetConnection = database.getConnection;
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const flowId = "ed874af7-fd46-4a33-a732-cb1254d8e072";
  const account = {
    Id: userId,
    Email: "client@example.test",
    IsActive: true,
    ClientAccountStatus: "Active",
    FirstTimeLogin: false,
    MustChangePassword: false,
    TemporaryPasswordExpiresAt: null,
    SecurityStamp: "client-security-stamp",
    LockoutEnabled: true,
    LockoutEnd: null,
    AccessFailedCount: 0,
    MobileNumber: "+15551234567",
  };
  const challenge = {
    Id: flowId,
    UserId: userId,
    Purpose: "PasswordReset",
    EmailOtpHash: await bcrypt.hash("123456", 10),
    MobileOtpHash: await bcrypt.hash("654321", 10),
    ExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
    ConsumedAt: null,
    FailedAttempts: 0,
  };
  let savedPasswordHash;
  database.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (statement, parameters) => {
      if (statement.startsWith("SELECT * FROM `ClientAuthChallenges`")) {
        return [[challenge.Id === parameters[0] ? challenge : null].filter(Boolean)];
      }
      if (statement.includes("FROM `AspNetUsers` AS u")) return [[account]];
      if (statement.includes("SET `EmailVerifiedAt` = ?")) {
        challenge.EmailVerifiedAt = parameters[0];
        challenge.MobileVerifiedAt = parameters[1];
        challenge.ResetTokenHash = parameters[2];
        challenge.ResetTokenExpiresAt = parameters[3];
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("UPDATE `AspNetUsers`") && statement.includes("`PasswordHash`")) {
        savedPasswordHash = parameters[0];
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("SELECT `Id` FROM `ClientAuthChallenges`")) {
        return [[challenge.ConsumedAt ? null : { Id: challenge.Id }].filter(Boolean)];
      }
      if (statement.startsWith("UPDATE `ClientAuthChallenges`") &&
        statement.includes("SET `EmailOtpHash` = NULL")) {
        challenge.ConsumedAt = parameters[0];
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 1 }];
    },
  });

  try {
    const verification = await clientAuthenticationService.verifyPasswordResetOtp({
      flowId,
      emailOtp: "123456",
      mobileOtp: "654321",
    });
    assert.equal(verification.verified, true);
    assert.match(verification.resetToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(
      challenge.ResetTokenHash,
      crypto.createHash("sha256").update(verification.resetToken).digest("hex").toUpperCase(),
    );
    const wrongResetToken =
      `${verification.resetToken[0] === "A" ? "B" : "A"}${verification.resetToken.slice(1)}`;

    await assert.rejects(
      clientAuthenticationService.setResetPassword({
        flowId,
        newPassword: "ClientPassword!2026",
        confirmNewPassword: "ClientPassword!2026",
        resetToken: wrongResetToken,
      }),
      (error) => error.code === "InvalidFlow",
    );

    await clientAuthenticationService.setResetPassword({
      flowId,
      newPassword: "ClientPassword!2026",
      confirmNewPassword: "ClientPassword!2026",
      resetToken: verification.resetToken,
    });
    assert.equal(
      await auth.verifyAspNetPasswordHash("ClientPassword!2026", savedPasswordHash),
      true,
    );
    assert.ok(challenge.ConsumedAt);
  } finally {
    database.getConnection = originalGetConnection;
  }
});

test("client OTP failures lock the account after the configured attempt limit", async () => {
  const originalGetConnection = database.getConnection;
  const originalMaxAttempts = process.env.CLIENT_OTP_MAX_ATTEMPTS;
  process.env.CLIENT_OTP_MAX_ATTEMPTS = "5";
  const userId = "6a0ad3ad-9a47-4be2-88d0-76e676495105";
  const flowId = "ed874af7-fd46-4a33-a732-cb1254d8e072";
  const account = {
    Id: userId,
    Email: "client@example.test",
    IsActive: true,
    ClientAccountStatus: "Active",
    FirstTimeLogin: false,
    MustChangePassword: false,
    TemporaryPasswordExpiresAt: null,
    SecurityStamp: "client-security-stamp",
    LockoutEnabled: true,
    LockoutEnd: null,
    AccessFailedCount: 0,
    MobileNumber: "+15551234567",
  };
  const challenge = {
    Id: flowId,
    UserId: userId,
    Purpose: "PasswordReset",
    EmailOtpHash: await bcrypt.hash("123456", 10),
    MobileOtpHash: await bcrypt.hash("654321", 10),
    ExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
    ConsumedAt: null,
    FailedAttempts: 0,
  };
  database.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (statement, parameters) => {
      if (statement.startsWith("SELECT * FROM `ClientAuthChallenges`")) {
        return [[challenge.Id === parameters[0] ? challenge : null].filter(Boolean)];
      }
      if (statement.includes("FROM `AspNetUsers` AS u")) return [[account]];
      if (statement.startsWith("UPDATE `AspNetUsers`") &&
        statement.includes("SET `AccessFailedCount` = ?, `LockoutEnd` = ?")) {
        account.AccessFailedCount = parameters[0];
        account.LockoutEnd = parameters[1];
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith("UPDATE `ClientAuthChallenges`") &&
        statement.includes("SET `FailedAttempts` = ?")) {
        challenge.FailedAttempts = parameters[0];
        challenge.ConsumedAt = parameters[1];
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 1 }];
    },
  });

  try {
    for (let attempt = 1; attempt < 5; attempt += 1) {
      await assert.rejects(
        clientAuthenticationService.verifyPasswordResetOtp({
          flowId,
          emailOtp: "000000",
          mobileOtp: "000001",
        }),
        (error) => error.code === "InvalidOtp",
      );
    }
    await assert.rejects(
      clientAuthenticationService.verifyPasswordResetOtp({
        flowId,
        emailOtp: "000000",
        mobileOtp: "000001",
      }),
      (error) => error.code === "AttemptsExceeded",
    );
    assert.equal(challenge.FailedAttempts, 5);
    assert.ok(challenge.ConsumedAt);
    assert.ok(account.LockoutEnd > new Date());
  } finally {
    database.getConnection = originalGetConnection;
    if (originalMaxAttempts === undefined) delete process.env.CLIENT_OTP_MAX_ATTEMPTS;
    else process.env.CLIENT_OTP_MAX_ATTEMPTS = originalMaxAttempts;
  }
});
