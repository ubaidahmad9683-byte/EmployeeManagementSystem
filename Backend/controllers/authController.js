const crypto = require("node:crypto");
const { promisify } = require("node:util");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const database = require("../config/database");
const passwordResetEmailSender = require("../services/passwordResetEmailSender");

const pbkdf2 = promisify(crypto.pbkdf2);
const REFRESH_TOKEN_PROVIDER = "ERPAurstech.Refresh";
const PASSWORD_RESET_TOKEN_PROVIDER = "ERPAurstech.PasswordReset";
const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const AUTHENTICATION_PROBLEM_TYPE = "https://www.rfc-editor.org/rfc/rfc9110#section-15.5.2";

function isCanonicalBase64(value) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const decoded = Buffer.from(value, "base64");
  return decoded.toString("base64").replace(/=+$/, "") === value.replace(/=+$/, "");
}

async function verifyAspNetPasswordHash(password, encodedHash) {
  if (typeof encodedHash !== "string" || !isCanonicalBase64(encodedHash)) return false;
  const bytes = Buffer.from(encodedHash, "base64");

  if (bytes[0] === 0) {
    if (bytes.length !== 49) return false;
    const derived = await pbkdf2(password, bytes.subarray(1, 17), 1000, 32, "sha1");
    return crypto.timingSafeEqual(derived, bytes.subarray(17));
  }

  if (bytes[0] !== 1 || bytes.length < 14) return false;

  const digest = new Map([
    [0, "sha1"],
    [1, "sha256"],
    [2, "sha512"],
  ]).get(bytes.readUInt32BE(1));
  const iterations = bytes.readUInt32BE(5);
  const saltLength = bytes.readUInt32BE(9);
  const subkeyOffset = 13 + saltLength;
  if (
    !digest ||
    iterations < 1 ||
    iterations > 1_000_000 ||
    saltLength < 16 ||
    saltLength > 1024 ||
    subkeyOffset >= bytes.length ||
    bytes.length - subkeyOffset > 1024
  ) {
    return false;
  }

  const salt = bytes.subarray(13, subkeyOffset);
  const storedSubkey = bytes.subarray(subkeyOffset);
  const derived = await pbkdf2(password, salt, iterations, storedSubkey.length, digest);
  return crypto.timingSafeEqual(derived, storedSubkey);
}

async function hashAspNetPassword(password) {
  const salt = crypto.randomBytes(16);
  const iterations = 100000;
  const subkey = await pbkdf2(password, salt, iterations, 32, "sha512");
  const header = Buffer.alloc(13);
  header[0] = 1;
  header.writeUInt32BE(2, 1);
  header.writeUInt32BE(iterations, 5);
  header.writeUInt32BE(salt.length, 9);
  return Buffer.concat([header, salt, subkey]).toString("base64");
}

async function verifyPassword(password, passwordHash) {
  if (typeof passwordHash !== "string") return false;
  if (passwordHash.startsWith("$2")) return bcrypt.compare(password, passwordHash);
  return verifyAspNetPasswordHash(password, passwordHash);
}

function getRows(result) {
  return Array.isArray(result) ? result : [];
}

async function execute(executor, statement, parameters = []) {
  const [result] = await executor.query(statement, parameters);
  return result;
}

async function withTransaction(work) {
  const connection = await database.getConnection();
  try {
    await connection.beginTransaction();
    try {
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "MySQL transaction failed and could not be rolled back",
          { cause: error },
        );
      }
      throw error;
    }
  } finally {
    connection.release();
  }
}

function isDatabaseUnavailable(error) {
  return new Set([
    "ECONNREFUSED",
    "ER_ACCESS_DENIED_ERROR",
    "ER_CON_COUNT_ERROR",
    "ESOCKET",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ER_BAD_DB_ERROR",
    "PROTOCOL_CONNECTION_LOST",
    "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR",
  ]).has(error?.code);
}

function toUtcIso(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseCookie(header, name) {
  const prefix = `${name}=`;
  const value = (header || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!value) return null;
  try {
    return decodeURIComponent(value.slice(prefix.length));
  } catch {
    return null;
  }
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex").toUpperCase();
}

function parseRefreshToken(token) {
  if (typeof token !== "string" || token.length > 256) return null;
  const separator = token.indexOf(".");
  if (separator <= 0 || separator === token.length - 1) return null;
  const tokenId = token.slice(0, separator);
  const secret = token.slice(separator + 1);
  if (!/^[0-9a-f]{32}$/i.test(tokenId) || !/^[A-Za-z0-9_-]{80,}$/.test(secret)) return null;
  return { tokenId, secret };
}

function isLockedOut(user) {
  if (!user.LockoutEnabled || !user.LockoutEnd) return false;
  const lockoutEnd = new Date(user.LockoutEnd);
  return !Number.isNaN(lockoutEnd.getTime()) && lockoutEnd > new Date();
}

function validJwtSettings() {
  const secret = process.env.JWT_SECRET || "";
  const expiresMinutes = Number(process.env.JWT_EXPIRES_MINUTES || 15);
  const refreshDays = Number(process.env.REFRESH_TOKEN_DAYS || 14);
  const setupTokenMinutes = Number(process.env.CLIENT_SETUP_TOKEN_MINUTES || 15);
  if (
    Buffer.byteLength(secret, "utf8") < 32 ||
    !Number.isSafeInteger(expiresMinutes) ||
    expiresMinutes <= 0 ||
    !Number.isSafeInteger(refreshDays) ||
    refreshDays <= 0 ||
    !Number.isSafeInteger(setupTokenMinutes) ||
    setupTokenMinutes <= 0
  ) {
    return null;
  }
  return {
    secret,
    issuer: process.env.JWT_ISSUER || "ERP",
    audience: process.env.JWT_AUDIENCE || "ERP.Client",
    expiresMinutes,
    refreshDays,
    setupTokenMinutes,
  };
}

function createAccessToken(user, roles, settings, purpose) {
  const expiresAt = new Date(Date.now() + settings.expiresMinutes * 60 * 1000);
  const claims = {
    sub: String(user.Id),
    security_stamp: user.SecurityStamp || "",
  };
  if (purpose) {
    claims.purpose = purpose;
  } else {
    claims.email = user.Email || "";
    claims.role = roles;
  }
  const token = jwt.sign(claims, settings.secret, {
    algorithm: "HS256",
    issuer: settings.issuer,
    audience: settings.audience,
    expiresIn: `${settings.expiresMinutes}m`,
    jwtid: crypto.randomUUID(),
  });
  return { token, expiresAt };
}

function createSetupToken(user, settings, expiresAt) {
  return jwt.sign(
    {
      sub: String(user.Id),
      security_stamp: user.SecurityStamp || "",
      purpose: "client-password-setup",
    },
    settings.secret,
    {
      algorithm: "HS256",
      issuer: settings.issuer,
      audience: settings.audience,
      expiresIn: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
      jwtid: crypto.randomUUID(),
    },
  );
}

function createRefreshToken(user, settings) {
  const tokenId = crypto.randomUUID().replace(/-/g, "");
  const secret = crypto.randomBytes(64).toString("base64url");
  const expiresAt = new Date(Date.now() + settings.refreshDays * 24 * 60 * 60 * 1000);
  const value = [
    hashToken(secret),
    Math.floor(expiresAt.getTime() / 1000),
    user.SecurityStamp || "",
  ].join("|");
  return {
    name: tokenId,
    token: `${tokenId}.${secret}`,
    value,
    expiresAt,
  };
}

function setRefreshCookie(res, token, expiresAt) {
  res.cookie("erp.refresh", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "strict",
    path: "/api/v1/auth",
    expires: expiresAt,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie("erp.refresh", {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "strict",
    path: "/api/v1/auth",
  });
}

function problemDetails(req, status, title, extras = {}) {
  return {
    title,
    status,
    instance: req.path,
    ...extras,
  };
}

function sendUnauthorized(req, res, title = "Invalid email or password.") {
  return res.status(401).json(problemDetails(req, 401, title, {
    type: AUTHENTICATION_PROBLEM_TYPE,
  }));
}

function validateLogin(req, res) {
  const body = req.body || {};
  const emailValue = body.email === undefined ? body.Email : body.email;
  const passwordValue = body.password === undefined ? body.Password : body.password;
  const email = typeof emailValue === "string" ? emailValue : "";
  const password = typeof passwordValue === "string" ? passwordValue : "";
  const errors = {};

  if (!email) errors.Email = ["'Email' must not be empty."];
  else {
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
      errors.Email = ["'Email' is not a valid email address."];
    }
    if (email.length > 256) {
      errors.Email = [
        ...(errors.Email || []),
        `The length of 'Email' must be 256 characters or fewer. You entered ${email.length} characters.`,
      ];
    }
  }
  if (!password) errors.Password = ["'Password' must not be empty."];
  else if (password.length > 256) {
    errors.Password = [
      `The length of 'Password' must be 256 characters or fewer. You entered ${password.length} characters.`,
    ];
  }

  if (Object.keys(errors).length) {
    res.status(400).json(problemDetails(req, 400, "One or more validation errors occurred.", {
      type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
      errors,
    }));
    return null;
  }
  return { email, password };
}

async function rolesForUser(userId, executor = database) {
  const result = await execute(
    executor,
    `SELECT r.\`Name\`
     FROM \`AspNetUserRoles\` AS ur
     INNER JOIN \`AspNetRoles\` AS r ON r.\`Id\` = ur.\`RoleId\`
     WHERE ur.\`UserId\` = ?`,
    [userId],
  );
  return getRows(result).map((row) => row.Name).filter(Boolean);
}

async function isApprovedClient(userId, executor = database) {
  const result = await execute(
    executor,
    `SELECT \`UserId\`
     FROM \`Clients\`
     WHERE \`UserId\` = ? AND \`RegistrationStatus\` = 'Approved'
     LIMIT 1`,
    [userId],
  );
  return getRows(result).length === 1;
}

async function isApprovedEmployee(userId, executor = database) {
  const result = await execute(
    executor,
    `SELECT \`UserId\`
     FROM \`Employees\`
     WHERE \`UserId\` = ? AND \`RegistrationStatus\` = 'Approved'
     LIMIT 1`,
    [userId],
  );
  return getRows(result).length === 1;
}

async function passesAccountRequirements(user, roles, executor = database) {
  if (roles.includes("Client") && !(await isApprovedClient(user.Id, executor))) return false;
  if (roles.includes("Employee") && !(await isApprovedEmployee(user.Id, executor))) return false;
  return true;
}

async function persistLogin(user, refresh) {
  await withTransaction(async (transaction) => {
    await execute(
      transaction,
      `UPDATE \`AspNetUsers\`
       SET \`AccessFailedCount\` = 0
       WHERE \`Id\` = ? AND \`AccessFailedCount\` <> 0`,
      [user.Id],
    );
    await execute(
      transaction,
      `INSERT INTO \`AspNetUserTokens\` (\`UserId\`, \`LoginProvider\`, \`Name\`, \`Value\`)
       VALUES (?, ?, ?, ?)`,
      [user.Id, REFRESH_TOKEN_PROVIDER, refresh.name, refresh.value],
    );
    await execute(
      transaction,
      `INSERT INTO \`AuditLogs\`
       (\`Id\`, \`ActorUserId\`, \`Action\`, \`EntityName\`, \`EntityId\`, \`OccurredAt\`, \`CorrelationId\`, \`Changes\`)
       VALUES (UUID(), ?, 'LoginSucceeded', 'Authentication', ?, UTC_TIMESTAMP(6), NULL, NULL)`,
      [user.Id, user.Id],
    );
  });
}

async function login(req, res, next) {
  const credentials = validateLogin(req, res);
  if (!credentials) return;

  const settings = validJwtSettings();
  if (!settings) {
    res.status(503).json(problemDetails(req, 503, "JWT signing configuration is unavailable."));
    return;
  }

  try {
    const lookup = await execute(
      database,
      `SELECT \`Id\`, \`Email\`, \`NormalizedEmail\`, \`PasswordHash\`, \`IsActive\`,
         \`FirstTimeLogin\`, \`MustChangePassword\`, \`ClientAccountStatus\`,
         \`TemporaryPasswordExpiresAt\`, \`SecurityStamp\`, \`LockoutEnabled\`,
         \`LockoutEnd\`, \`AccessFailedCount\`
       FROM \`AspNetUsers\`
       WHERE \`NormalizedEmail\` = ?
       LIMIT 2`,
      [credentials.email.toUpperCase()],
    );
    const users = getRows(lookup);
    if (users.length !== 1) return sendUnauthorized(req, res);

    const user = users[0];
    if (!user.IsActive || isLockedOut(user)) return sendUnauthorized(req, res);

    if (!(await verifyPassword(credentials.password, user.PasswordHash))) {
      await execute(
        database,
        `UPDATE \`AspNetUsers\`
         SET \`AccessFailedCount\` =
               CASE WHEN \`LockoutEnabled\` = 1 AND \`AccessFailedCount\` + 1 >= ?
                    THEN 0 ELSE \`AccessFailedCount\` + 1 END,
             \`LockoutEnd\` =
               CASE WHEN \`LockoutEnabled\` = 1 AND \`AccessFailedCount\` + 1 >= ?
                    THEN ? ELSE \`LockoutEnd\` END
         WHERE \`Id\` = ?
           AND (\`LockoutEnd\` IS NULL OR \`LockoutEnd\` <= UTC_TIMESTAMP(6))`,
        [
          LOCKOUT_MAX_ATTEMPTS,
          LOCKOUT_MAX_ATTEMPTS,
          new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000),
          user.Id,
        ],
      );
      return sendUnauthorized(req, res);
    }

    const roles = await rolesForUser(user.Id);
    if (!(await passesAccountRequirements(user, roles))) return sendUnauthorized(req, res);

    const now = new Date();
    const setupExpiresAt = user.TemporaryPasswordExpiresAt
      ? new Date(user.TemporaryPasswordExpiresAt)
      : null;
    const requiresPasswordSetup =
      roles.includes("Client") &&
      user.ClientAccountStatus === "ApprovedPasswordSetupPending" &&
      user.FirstTimeLogin &&
      user.MustChangePassword &&
      setupExpiresAt &&
      setupExpiresAt > now;

    if (requiresPasswordSetup) {
      const expiresAt = new Date(Date.now() + settings.setupTokenMinutes * 60 * 1000);
      const setupToken = createSetupToken(user, settings, expiresAt);
      clearRefreshCookie(res);
      res.json({
        accessToken: null,
        expiresAtUtc: expiresAt.toISOString(),
        roles,
        requiresPasswordSetup: true,
        setupToken,
      });
      return;
    }

    if (
      roles.includes("Client") &&
      (user.ClientAccountStatus !== "Active" || user.FirstTimeLogin || user.MustChangePassword)
    ) {
      return sendUnauthorized(req, res);
    }

    const refresh = createRefreshToken(user, settings);
    const access = createAccessToken(user, roles, settings);
    await persistLogin(user, refresh);
    setRefreshCookie(res, refresh.token, refresh.expiresAt);
    res.json({
      accessToken: access.token,
      expiresAtUtc: access.expiresAt.toISOString(),
      roles,
      requiresPasswordSetup: false,
      setupToken: null,
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      res.status(503).json(problemDetails(req, 503, "Database is unavailable."));
      return;
    }
    next(error);
  }
}

function parseStoredRefreshToken(value) {
  if (typeof value !== "string") return null;
  const parts = value.split("|", 3);
  if (parts.length !== 3 || !/^[0-9A-F]{64}$/.test(parts[0]) || !/^\d+$/.test(parts[1])) {
    return null;
  }
  const expirySeconds = Number(parts[1]);
  if (!Number.isSafeInteger(expirySeconds)) return null;
  return {
    hash: parts[0],
    expiresAt: new Date(expirySeconds * 1000),
    securityStamp: parts[2],
  };
}

function fixedTimeHexEqual(left, right) {
  if (!/^[0-9A-F]{64}$/.test(left) || !/^[0-9A-F]{64}$/.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function validatePasswordResetRequest(req, res, complete = false) {
  const body = req.body || {};
  const emailValue = body.email === undefined ? body.Email : body.email;
  const email = typeof emailValue === "string" ? emailValue : "";
  const errors = {};
  if (!email) errors.Email = ["'Email' must not be empty."];
  else {
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) errors.Email = ["'Email' is not a valid email address."];
    if (email.length > 256) {
      errors.Email = [
        ...(errors.Email || []),
        `The length of 'Email' must be 256 characters or fewer. You entered ${email.length} characters.`,
      ];
    }
  }

  if (!complete) {
    if (Object.keys(errors).length) {
      res.status(400).json(problemDetails(req, 400, "One or more validation errors occurred.", {
        type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
        errors,
      }));
      return null;
    }
    return { email };
  }

  const tokenValue = body.token === undefined ? body.Token : body.token;
  const passwordValue = body.newPassword === undefined ? body.NewPassword : body.newPassword;
  const token = typeof tokenValue === "string" ? tokenValue : "";
  const newPassword = typeof passwordValue === "string" ? passwordValue : "";
  if (!token) errors.Token = ["'Token' must not be empty."];
  else if (token.length > 4096) {
    errors.Token = [`The length of 'Token' must be 4096 characters or fewer. You entered ${token.length} characters.`];
  }
  if (!newPassword) errors.NewPassword = ["'New Password' must not be empty."];
  else if (newPassword.length < 12 || newPassword.length > 128) {
    errors.NewPassword = ["The new password must be between 12 and 128 characters."];
  }

  if (Object.keys(errors).length) {
    res.status(400).json(problemDetails(req, 400, "One or more validation errors occurred.", {
      type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
      errors,
    }));
    return null;
  }
  return { email, token, newPassword };
}

function passwordPolicyErrors(password) {
  const errors = [];
  if (!/[A-Z]/.test(password)) errors.push("Passwords must have at least one uppercase ('A'-'Z').");
  if (!/[a-z]/.test(password)) errors.push("Passwords must have at least one lowercase ('a'-'z').");
  if (!/[0-9]/.test(password)) errors.push("Passwords must have at least one digit ('0'-'9').");
  if (!/[^\p{L}\p{Nd}]/u.test(password)) errors.push("Passwords must have at least one non alphanumeric character.");
  return errors;
}

function parsePasswordResetToken(token) {
  if (typeof token !== "string" || token.length > 256) return null;
  const separator = token.indexOf(".");
  if (separator <= 0 || separator === token.length - 1) return null;
  const tokenId = token.slice(0, separator);
  const secret = token.slice(separator + 1);
  if (!/^[0-9a-f]{32}$/i.test(tokenId) || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  return { tokenId, secret };
}

async function refresh(req, res, next) {
  const token = parseCookie(req.headers.cookie, "erp.refresh");
  const parsedToken = parseRefreshToken(token);
  const settings = validJwtSettings();
  if (!parsedToken || !settings) {
    clearRefreshCookie(res);
    res.status(401).json(problemDetails(req, 401, "The session has expired. Sign in again."));
    return;
  }

  try {
    const rotated = await withTransaction(async (transaction) => {
      const lookup = await execute(
        transaction,
        `SELECT t.\`UserId\`, t.\`Value\`, u.\`Id\`, u.\`Email\`, u.\`IsActive\`,
           u.\`ClientAccountStatus\`, u.\`FirstTimeLogin\`, u.\`MustChangePassword\`,
           u.\`SecurityStamp\`, u.\`LockoutEnabled\`, u.\`LockoutEnd\`,
           u.\`TemporaryPasswordExpiresAt\`
         FROM \`AspNetUserTokens\` AS t
         INNER JOIN \`AspNetUsers\` AS u ON u.\`Id\` = t.\`UserId\`
         WHERE t.\`LoginProvider\` = ? AND t.\`Name\` = ?
         LIMIT 1
         FOR UPDATE`,
        [REFRESH_TOKEN_PROVIDER, parsedToken.tokenId],
      );
      const row = getRows(lookup)[0];
      const stored = parseStoredRefreshToken(row?.Value);
      if (
        !row ||
        !stored ||
        stored.expiresAt <= new Date() ||
        !fixedTimeHexEqual(stored.hash, hashToken(parsedToken.secret)) ||
        !row.IsActive ||
        isLockedOut(row) ||
        stored.securityStamp !== (row.SecurityStamp || "")
      ) {
        return null;
      }

      const roles = await rolesForUser(row.UserId, transaction);
      const user = {
        Id: row.UserId,
        Email: row.Email,
        SecurityStamp: row.SecurityStamp,
        IsActive: row.IsActive,
        ClientAccountStatus: row.ClientAccountStatus,
        FirstTimeLogin: row.FirstTimeLogin,
        MustChangePassword: row.MustChangePassword,
      };
      if (
        !(await passesAccountRequirements(user, roles, transaction)) ||
        (roles.includes("Client") &&
          (row.ClientAccountStatus !== "Active" || row.FirstTimeLogin || row.MustChangePassword)) ||
        (roles.includes("Employee") && !(await isApprovedEmployee(row.UserId, transaction)))
      ) {
        return null;
      }

      const refreshToken = createRefreshToken(user, settings);
      const accessToken = createAccessToken(user, roles, settings);
      const deleted = await execute(
        transaction,
        `DELETE FROM \`AspNetUserTokens\`
         WHERE \`UserId\` = ? AND \`LoginProvider\` = ?
           AND \`Name\` = ? AND \`Value\` = ?`,
        [row.UserId, REFRESH_TOKEN_PROVIDER, parsedToken.tokenId, row.Value],
      );
      if (deleted.affectedRows !== 1) return null;

      await execute(
        transaction,
        `INSERT INTO \`AspNetUserTokens\` (\`UserId\`, \`LoginProvider\`, \`Name\`, \`Value\`)
         VALUES (?, ?, ?, ?)`,
        [row.UserId, REFRESH_TOKEN_PROVIDER, refreshToken.name, refreshToken.value],
      );
      await execute(
        transaction,
        `INSERT INTO \`AuditLogs\`
         (\`Id\`, \`ActorUserId\`, \`Action\`, \`EntityName\`, \`EntityId\`, \`OccurredAt\`, \`CorrelationId\`, \`Changes\`)
         VALUES (UUID(), ?, 'RefreshSucceeded', 'Authentication', ?, UTC_TIMESTAMP(6), NULL, NULL)`,
        [row.UserId, row.UserId],
      );
      return { user, roles, refreshToken, accessToken };
    });

    if (!rotated) {
      clearRefreshCookie(res);
      res.status(401).json(problemDetails(req, 401, "The session has expired. Sign in again."));
      return;
    }

    setRefreshCookie(res, rotated.refreshToken.token, rotated.refreshToken.expiresAt);
    res.json({
      accessToken: rotated.accessToken.token,
      expiresAtUtc: rotated.accessToken.expiresAt.toISOString(),
      roles: rotated.roles,
      requiresPasswordSetup: false,
      setupToken: null,
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      res.status(503).json(problemDetails(req, 503, "Database is unavailable."));
      return;
    }
    next(error);
  }
}

async function requestPasswordReset(req, res, next) {
  const request = validatePasswordResetRequest(req, res);
  if (!request) return;
  if (!passwordResetEmailSender.isConfigured()) {
    res.status(503).json(problemDetails(req, 503, "Password reset email delivery is not configured."));
    return;
  }

  const genericResponse = {
    message: "If an active account matches this email, a password reset link will be sent.",
  };
  try {
    const lookup = await execute(
      database,
      `SELECT \`Id\`, \`Email\`, \`SecurityStamp\`
       FROM \`AspNetUsers\`
       WHERE \`NormalizedEmail\` = ? AND \`IsActive\` = 1
       LIMIT 2`,
      [request.email.trim().toUpperCase()],
    );
    const users = getRows(lookup);
    if (users.length !== 1) {
      res.json(genericResponse);
      return;
    }

    const user = users[0];
    const tokenId = crypto.randomUUID().replace(/-/g, "");
    const secret = crypto.randomBytes(32).toString("base64url");
    const token = `${tokenId}.${secret}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const storedValue = [
      hashToken(secret),
      Math.floor(expiresAt.getTime() / 1000),
      user.SecurityStamp || "",
    ].join("|");

    await withTransaction(async (transaction) => {
      await execute(
        transaction,
        `DELETE FROM \`AspNetUserTokens\`
         WHERE \`UserId\` = ? AND \`LoginProvider\` = ?`,
        [user.Id, PASSWORD_RESET_TOKEN_PROVIDER],
      );
      await execute(
        transaction,
        `INSERT INTO \`AspNetUserTokens\` (\`UserId\`, \`LoginProvider\`, \`Name\`, \`Value\`)
         VALUES (?, ?, ?, ?)`,
        [user.Id, PASSWORD_RESET_TOKEN_PROVIDER, tokenId, storedValue],
      );
    });

    try {
      await passwordResetEmailSender.sendPasswordResetEmail(user.Email, token);
    } catch {
      await withTransaction(async (transaction) => {
        await execute(
          transaction,
          `DELETE FROM \`AspNetUserTokens\`
           WHERE \`UserId\` = ? AND \`LoginProvider\` = ? AND \`Name\` = ?`,
          [user.Id, PASSWORD_RESET_TOKEN_PROVIDER, tokenId],
        );
      });
      console.error("Password reset email delivery failed.");
      res.status(503).json(problemDetails(req, 503, "Password reset email delivery is unavailable."));
      return;
    }

    res.json(genericResponse);
  } catch (error) {
    next(error);
  }
}

async function completePasswordReset(req, res, next) {
  const request = validatePasswordResetRequest(req, res, true);
  if (!request) return;
  const parsedToken = parsePasswordResetToken(request.token);
  if (!parsedToken) {
    res.status(400).json(problemDetails(req, 400, "Password reset could not be completed.", {
      detail: "The reset request is invalid or has expired.",
    }));
    return;
  }

  const policyErrors = passwordPolicyErrors(request.newPassword);
  if (policyErrors.length) {
    res.status(400).json(problemDetails(req, 400, "Password reset could not be completed.", {
      detail: policyErrors.join(" "),
    }));
    return;
  }

  try {
    const normalizedEmail = request.email.trim().toUpperCase();
    const result = await withTransaction(async (transaction) => {
      const lookup = await execute(
        transaction,
        `SELECT t.\`UserId\`, t.\`Value\`, u.\`Id\`, u.\`SecurityStamp\`,
           u.\`IsActive\`, u.\`EmailConfirmed\`
         FROM \`AspNetUserTokens\` AS t
         INNER JOIN \`AspNetUsers\` AS u ON u.\`Id\` = t.\`UserId\`
         WHERE t.\`LoginProvider\` = ? AND t.\`Name\` = ?
           AND u.\`NormalizedEmail\` = ?
         LIMIT 1
         FOR UPDATE`,
        [PASSWORD_RESET_TOKEN_PROVIDER, parsedToken.tokenId, normalizedEmail],
      );
      const row = getRows(lookup)[0];
      const stored = parseStoredRefreshToken(row?.Value);
      if (
        !row ||
        !stored ||
        stored.expiresAt <= new Date() ||
        !fixedTimeHexEqual(stored.hash, hashToken(parsedToken.secret)) ||
        stored.securityStamp !== (row.SecurityStamp || "")
      ) {
        return false;
      }

      if (!row.IsActive) {
        const employeeRole = await execute(
          transaction,
          `SELECT 1
           FROM \`AspNetUserRoles\` AS ur
           INNER JOIN \`AspNetRoles\` AS r ON r.\`Id\` = ur.\`RoleId\`
           WHERE ur.\`UserId\` = ? AND r.\`Name\` = 'Employee'
           LIMIT 1`,
          [row.UserId],
        );
        const employee = getRows(employeeRole).length
          ? await execute(
            transaction,
            `SELECT 1 FROM \`Employees\`
             WHERE \`UserId\` = ?
               AND \`RegistrationStatus\` <> 'Rejected'
               AND \`EmploymentStatus\` NOT IN ('Inactive', 'Terminated')
             LIMIT 1`,
            [row.UserId],
          )
          : [];
        if (!getRows(employee).length) return false;
      }

      const passwordHash = await hashAspNetPassword(request.newPassword);
      await execute(
        transaction,
        `UPDATE \`AspNetUsers\`
         SET \`PasswordHash\` = ?, \`SecurityStamp\` = LOWER(UUID()),
             \`ConcurrencyStamp\` = LOWER(UUID()), \`EmailConfirmed\` = 1
         WHERE \`Id\` = ?`,
        [passwordHash, row.UserId],
      );
      await execute(
        transaction,
        `DELETE FROM \`AspNetUserTokens\`
         WHERE \`UserId\` = ? AND \`LoginProvider\` IN (?, ?)`,
        [row.UserId, REFRESH_TOKEN_PROVIDER, PASSWORD_RESET_TOKEN_PROVIDER],
      );
      await execute(
        transaction,
        `INSERT INTO \`AuditLogs\`
         (\`Id\`, \`ActorUserId\`, \`Action\`, \`EntityName\`, \`EntityId\`, \`OccurredAt\`, \`CorrelationId\`, \`Changes\`)
         VALUES (UUID(), ?, 'PasswordResetCompleted', 'Authentication', ?, UTC_TIMESTAMP(6), NULL, NULL)`,
        [row.UserId, row.UserId],
      );
      return true;
    });

    if (!result) {
      res.status(400).json(problemDetails(req, 400, "Password reset could not be completed.", {
        detail: "The reset request is invalid or has expired.",
      }));
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function logout(req, res, next) {
  clearRefreshCookie(res);
  const userId = req.user?.sub;
  if (typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    res.status(401).end();
    return;
  }

  try {
    const loggedOut = await withTransaction(async (transaction) => {
      const update = await execute(
        transaction,
        `UPDATE \`AspNetUsers\`
         SET \`SecurityStamp\` = LOWER(UUID())
         WHERE \`Id\` = ?`,
        [userId],
      );
      if (update.affectedRows !== 1) return false;
      await execute(
        transaction,
        `DELETE FROM \`AspNetUserTokens\`
         WHERE \`UserId\` = ? AND \`LoginProvider\` = ?`,
        [userId, REFRESH_TOKEN_PROVIDER],
      );
      await execute(
        transaction,
        `INSERT INTO \`AuditLogs\`
         (\`Id\`, \`ActorUserId\`, \`Action\`, \`EntityName\`, \`EntityId\`, \`OccurredAt\`, \`CorrelationId\`, \`Changes\`)
         VALUES (UUID(), ?, 'LogoutSucceeded', 'Authentication', ?, UTC_TIMESTAMP(6), NULL, NULL)`,
        [userId, userId],
      );
      return true;
    });
    if (!loggedOut) {
      res.status(401).end();
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

module.exports = {
  completePasswordReset,
  execute,
  getRows,
  hashAspNetPassword,
  login,
  logout,
  parseRefreshToken,
  passwordPolicyErrors,
  refresh,
  requestPasswordReset,
  verifyAspNetPasswordHash,
  withTransaction,
};
