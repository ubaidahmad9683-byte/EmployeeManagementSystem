const crypto = require("node:crypto");
const bcrypt = require("bcrypt");
const database = require("../config/database");
const {
  execute,
  getRows,
  hashAspNetPassword,
  passwordPolicyErrors,
  withTransaction,
} = require("../controllers/authController");
const brevoSmsSender = require("./brevoSmsSender");
const smtpMailer = require("./smtpMailer");

const GENERIC_RESET_MESSAGE =
  "If an approved client account matches, verification codes will be sent to its registered email and mobile.";
const CLIENT_ROLE_STATUS = "ApprovedPasswordSetupPending";

class ClientAuthWorkflowError extends Error {
  constructor(code) {
    super(`Client authentication operation failed: ${code}.`);
    this.code = code;
  }
}

function readSettings() {
  const values = [
    ["CLIENT_OTP_EXPIRY_MINUTES", 5, 1, 60],
    ["CLIENT_OTP_RESEND_COOLDOWN_SECONDS", 60, 1, 3600],
    ["CLIENT_OTP_MAX_ATTEMPTS", 5, 1, 20],
    ["CLIENT_OTP_LOCKOUT_MINUTES", 15, 1, 1440],
  ];
  const settings = {};
  for (const [name, fallback, minimum, maximum] of values) {
    const raw = process.env[name];
    const value = raw === undefined || raw === "" ? fallback : Number(raw);
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) return null;
    settings[name] = value;
  }
  return {
    expiryMinutes: settings.CLIENT_OTP_EXPIRY_MINUTES,
    cooldownSeconds: settings.CLIENT_OTP_RESEND_COOLDOWN_SECONDS,
    maxAttempts: settings.CLIENT_OTP_MAX_ATTEMPTS,
    lockoutMinutes: settings.CLIENT_OTP_LOCKOUT_MINUTES,
  };
}

function ensureDeliveryConfigured() {
  if (!smtpMailer.isConfigured() || !brevoSmsSender.isConfigured()) {
    throw new ClientAuthWorkflowError("DeliveryUnavailable");
  }
}

function asDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isLockedOut(user, now = new Date()) {
  const lockoutEnd = asDate(user.LockoutEnd);
  return Boolean(lockoutEnd && lockoutEnd > now);
}

function isSetupAccount(user, now = new Date()) {
  const temporaryPasswordExpiresAt = asDate(user.TemporaryPasswordExpiresAt);
  return Boolean(
    user &&
    user.IsActive &&
    user.ClientAccountStatus === CLIENT_ROLE_STATUS &&
    user.FirstTimeLogin &&
    user.MustChangePassword &&
    temporaryPasswordExpiresAt &&
    temporaryPasswordExpiresAt > now,
  );
}

function isResetAccount(user, now = new Date()) {
  return Boolean(
    user &&
    user.IsActive &&
    !isLockedOut(user, now) &&
    ["Active", CLIENT_ROLE_STATUS].includes(user.ClientAccountStatus),
  );
}

async function getClientAccount(executor, userId) {
  const result = await execute(
    executor,
    `SELECT u.\`Id\`, u.\`Email\`, u.\`IsActive\`, u.\`ClientAccountStatus\`,
       u.\`FirstTimeLogin\`, u.\`MustChangePassword\`, u.\`TemporaryPasswordExpiresAt\`,
       u.\`SecurityStamp\`, u.\`LockoutEnabled\`, u.\`LockoutEnd\`, u.\`AccessFailedCount\`,
       c.\`MobileNumber\`
     FROM \`AspNetUsers\` AS u
     INNER JOIN \`Clients\` AS c ON c.\`UserId\` = u.\`Id\`
     WHERE u.\`Id\` = ? AND c.\`RegistrationStatus\` = 'Approved'
     LIMIT 1
     FOR UPDATE`,
    [userId],
  );
  return getRows(result)[0] || null;
}

async function getChallenge(executor, flowId, purpose, lock = true) {
  const result = await execute(
    executor,
    `SELECT * FROM \`ClientAuthChallenges\`
     WHERE \`Id\` = ? AND \`Purpose\` = ?${lock ? " FOR UPDATE" : ""}`,
    [flowId, purpose],
  );
  return getRows(result)[0] || null;
}

async function getUserChallenge(executor, userId, purpose) {
  const result = await execute(
    executor,
    `SELECT * FROM \`ClientAuthChallenges\`
     WHERE \`UserId\` = ? AND \`Purpose\` = ?
     LIMIT 1 FOR UPDATE`,
    [userId, purpose],
  );
  return getRows(result)[0] || null;
}

async function createChallenge(executor, userId, purpose, flowId) {
  const version = crypto.randomBytes(8);
  const existing = await getUserChallenge(executor, userId, purpose);
  if (existing) {
    await execute(
      executor,
      `UPDATE \`ClientAuthChallenges\`
       SET \`Id\` = ?, \`EmailOtpHash\` = NULL, \`MobileOtpHash\` = NULL,
           \`ResetTokenHash\` = NULL, \`ResetTokenExpiresAt\` = NULL,
           \`EmailVerifiedAt\` = NULL, \`MobileVerifiedAt\` = NULL,
           \`ExpiresAt\` = NULL, \`LastSentAt\` = NULL, \`ResendAvailableAt\` = NULL,
           \`ConsumedAt\` = NULL, \`FailedAttempts\` = 0,
           \`CreatedAt\` = UTC_TIMESTAMP(6), \`UpdatedAt\` = UTC_TIMESTAMP(6),
           \`CreatedByUserId\` = ?, \`UpdatedByUserId\` = ?, \`Version\` = ?
       WHERE \`UserId\` = ? AND \`Purpose\` = ?`,
      [flowId, userId, userId, version, userId, purpose],
    );
    return;
  }

  await execute(
    executor,
    `INSERT INTO \`ClientAuthChallenges\`
     (\`Id\`, \`UserId\`, \`Purpose\`, \`EmailOtpHash\`, \`MobileOtpHash\`,
      \`EmailVerifiedAt\`, \`MobileVerifiedAt\`, \`ExpiresAt\`, \`LastSentAt\`,
      \`ResendAvailableAt\`, \`ConsumedAt\`, \`FailedAttempts\`, \`CreatedAt\`,
      \`UpdatedAt\`, \`CreatedByUserId\`, \`UpdatedByUserId\`, \`Version\`,
      \`ResetTokenHash\`, \`ResetTokenExpiresAt\`)
     VALUES (?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0,
             UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), ?, ?, ?, NULL, NULL)`,
    [flowId, userId, purpose, userId, userId, version],
  );
}

async function consumeChallenge(executor, challenge, userId, at = new Date()) {
  await execute(
    executor,
    `UPDATE \`ClientAuthChallenges\`
     SET \`EmailOtpHash\` = NULL, \`MobileOtpHash\` = NULL,
         \`ResetTokenHash\` = NULL, \`ResetTokenExpiresAt\` = NULL,
         \`ConsumedAt\` = ?, \`UpdatedAt\` = ?, \`UpdatedByUserId\` = ?, \`Version\` = ?
     WHERE \`Id\` = ?`,
    [at, at, userId, crypto.randomBytes(8), challenge.Id],
  );
}

function maskEmail(email) {
  const parts = String(email || "").split("@", 2);
  if (parts.length !== 2 || !parts[0]) return "***";
  return `${parts[0].slice(0, Math.min(2, parts[0].length))}***@${parts[1]}`;
}

function maskMobile(mobile) {
  const digits = String(mobile || "").replace(/\D/g, "");
  return digits.length <= 2 ? "**" : `***${digits.slice(-2)}`;
}

function createFlowResponse(flowId, message, account, expiresAt) {
  return {
    flowId,
    message,
    ...(account
      ? { maskedEmail: maskEmail(account.Email), maskedMobile: maskMobile(account.MobileNumber) }
      : {}),
    ...(expiresAt ? { expiresAtUtc: expiresAt.toISOString() } : {}),
  };
}

function isVerified(challenge) {
  return Boolean(challenge.EmailVerifiedAt && challenge.MobileVerifiedAt);
}

function hasActiveCodes(challenge, now) {
  return Boolean(
    challenge.EmailOtpHash &&
    challenge.MobileOtpHash &&
    asDate(challenge.ExpiresAt) > now,
  );
}

async function issueCodes(flowId, userId, purpose, allowExistingCodesDuringCooldown) {
  const settings = readSettings();
  if (!settings) throw new ClientAuthWorkflowError("DeliveryUnavailable");
  ensureDeliveryConfigured();

  const issued = await withTransaction(async (transaction) => {
    let account;
    let challenge;
    if (purpose === "PasswordSetup") {
      account = await getClientAccount(transaction, userId);
      if (!account || !isSetupAccount(account)) {
        throw new ClientAuthWorkflowError("Unauthorized");
      }
      challenge = await getUserChallenge(transaction, userId, purpose);
      if (!challenge) {
        await createChallenge(transaction, userId, purpose, flowId);
        challenge = await getChallenge(transaction, flowId, purpose);
      } else if (challenge.ConsumedAt) {
        await createChallenge(transaction, userId, purpose, flowId);
        challenge = await getChallenge(transaction, flowId, purpose);
      }
    } else {
      const candidate = await getChallenge(transaction, flowId, purpose, false);
      if (!candidate || candidate.ConsumedAt) {
        return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
      }
      account = await getClientAccount(transaction, candidate.UserId);
      if (!account || !isResetAccount(account)) {
        challenge = await getChallenge(transaction, flowId, purpose);
        if (!challenge || challenge.ConsumedAt) {
          return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
        }
        await consumeChallenge(transaction, challenge, challenge.UserId);
        return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
      }
      challenge = await getChallenge(transaction, flowId, purpose);
      if (!challenge || challenge.UserId !== candidate.UserId || challenge.ConsumedAt) {
        return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
      }
      if (isVerified(challenge) && asDate(challenge.ResetTokenExpiresAt) > new Date()) {
        return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
      }
    }

    const now = new Date();
    if (isVerified(challenge) && asDate(challenge.ExpiresAt) > now) {
      return {
        response: createFlowResponse(
          challenge.Id,
          purpose === "PasswordSetup"
            ? "Both verification codes have already been verified."
            : GENERIC_RESET_MESSAGE,
          purpose === "PasswordSetup" ? account : null,
          asDate(challenge.ExpiresAt),
        ),
      };
    }

    const resendAvailableAt = asDate(challenge.ResendAvailableAt);
    if (resendAvailableAt && resendAvailableAt > now) {
      if (
        allowExistingCodesDuringCooldown &&
        hasActiveCodes(challenge, now)
      ) {
        return {
          response: createFlowResponse(
            challenge.Id,
            purpose === "PasswordSetup"
              ? "Verification codes have been sent to your registered email and mobile."
              : GENERIC_RESET_MESSAGE,
            purpose === "PasswordSetup" ? account : null,
            asDate(challenge.ExpiresAt),
          ),
        };
      }
      if (purpose === "PasswordSetup") {
        throw new ClientAuthWorkflowError("ResendTooSoon");
      }
      return { response: createFlowResponse(flowId, GENERIC_RESET_MESSAGE) };
    }

    const emailOtp = crypto.randomInt(1_000_000).toString().padStart(6, "0");
    const mobileOtp = crypto.randomInt(1_000_000).toString().padStart(6, "0");
    const [emailHash, mobileHash] = await Promise.all([
      bcrypt.hash(emailOtp, 10),
      bcrypt.hash(mobileOtp, 10),
    ]);
    const expiresAt = new Date(now.getTime() + settings.expiryMinutes * 60 * 1000);
    const resendAt = new Date(now.getTime() + settings.cooldownSeconds * 1000);
    await execute(
      transaction,
      `UPDATE \`ClientAuthChallenges\`
       SET \`EmailOtpHash\` = ?, \`MobileOtpHash\` = ?, \`EmailVerifiedAt\` = NULL,
           \`MobileVerifiedAt\` = NULL, \`ResetTokenHash\` = NULL,
           \`ResetTokenExpiresAt\` = NULL, \`ExpiresAt\` = ?, \`LastSentAt\` = ?,
           \`ResendAvailableAt\` = ?, \`ConsumedAt\` = NULL, \`FailedAttempts\` = 0,
           \`UpdatedAt\` = ?, \`UpdatedByUserId\` = ?, \`Version\` = ?
       WHERE \`Id\` = ?`,
      [
        emailHash,
        mobileHash,
        expiresAt,
        now,
        resendAt,
        now,
        account.Id,
        crypto.randomBytes(8),
        challenge.Id,
      ],
    );
    return {
      challengeId: challenge.Id,
      account,
      emailOtp,
      mobileOtp,
      expiresAt,
      response: createFlowResponse(
        challenge.Id,
        purpose === "PasswordSetup"
          ? "Verification codes have been sent to your registered email and mobile."
          : GENERIC_RESET_MESSAGE,
        purpose === "PasswordSetup" ? account : null,
        purpose === "PasswordSetup" ? expiresAt : null,
      ),
    };
  });

  if (!issued.emailOtp) return issued.response;
  try {
    const messagePurpose = purpose === "PasswordSetup" ? "PasswordSetup" : "PasswordReset";
    const emailText =
      `Your ERPAurstech verification code is ${issued.emailOtp}. ` +
      `It expires in ${settings.expiryMinutes} minutes. Do not share this code.`;
    await smtpMailer.sendMessage(
      issued.account.Email,
      purpose === "PasswordSetup"
        ? "Your client password setup code"
        : "Your client password reset code",
      emailText,
    );
    await brevoSmsSender.sendOtp(
      issued.account.MobileNumber,
      issued.mobileOtp,
      messagePurpose,
      settings.expiryMinutes,
    );
  } catch {
    await withTransaction(async (transaction) => {
      const challenge = await getChallenge(transaction, issued.challengeId, purpose);
      if (challenge && !challenge.ConsumedAt) {
        await execute(
          transaction,
          `UPDATE \`ClientAuthChallenges\`
           SET \`EmailOtpHash\` = NULL, \`MobileOtpHash\` = NULL,
               \`ExpiresAt\` = NULL, \`ResendAvailableAt\` = NULL,
               \`UpdatedAt\` = UTC_TIMESTAMP(6), \`UpdatedByUserId\` = ?, \`Version\` = ?
           WHERE \`Id\` = ?`,
          [issued.account.Id, crypto.randomBytes(8), issued.challengeId],
        );
      }
    });
    console.warn("Client authentication message delivery failed.");
    throw new ClientAuthWorkflowError("DeliveryUnavailable");
  }
  return issued.response;
}

async function sendSetupOtp(userId) {
  const flowId = crypto.randomUUID();
  return issueCodes(flowId, userId, "PasswordSetup", true);
}

async function startPasswordReset(identifier) {
  const settings = readSettings();
  if (!settings) throw new ClientAuthWorkflowError("DeliveryUnavailable");
  const normalizedIdentifier = identifier.trim();
  const lookup = await execute(
    database,
    `SELECT u.\`Id\`, u.\`IsActive\`, u.\`ClientAccountStatus\`,
       u.\`LockoutEnd\`, c.\`MobileNumber\`, c.\`Email\`
     FROM \`Clients\` AS c
     INNER JOIN \`AspNetUsers\` AS u ON u.\`Id\` = c.\`UserId\`
     WHERE c.\`RegistrationStatus\` = 'Approved'
       AND (c.\`Email\` = ? OR c.\`MobileNumber\` = ?)
     LIMIT 2`,
    [normalizedIdentifier, normalizedIdentifier],
  );
  const accounts = getRows(lookup);
  if (accounts.length !== 1 || !isResetAccount(accounts[0])) {
    return createFlowResponse(crypto.randomUUID(), GENERIC_RESET_MESSAGE);
  }

  const account = accounts[0];
  const flowId = crypto.randomUUID();
  const created = await withTransaction(async (transaction) => {
    const currentAccount = await getClientAccount(transaction, account.Id);
    if (!currentAccount || !isResetAccount(currentAccount)) return false;
    await createChallenge(transaction, account.Id, "PasswordReset", flowId);
    return true;
  });
  return createFlowResponse(created ? flowId : crypto.randomUUID(), GENERIC_RESET_MESSAGE);
}

async function sendPasswordResetOtp(flowId, allowExistingCodesDuringCooldown = true) {
  return issueCodes(flowId, null, "PasswordReset", allowExistingCodesDuringCooldown);
}

async function verifyOtp(request, purpose, expectedUserId = null) {
  const settings = readSettings();
  if (!settings) throw new ClientAuthWorkflowError("DeliveryUnavailable");
  const result = await withTransaction(async (transaction) => {
    const candidate = await getChallenge(transaction, request.flowId, purpose, false);
    if (!candidate) throw new ClientAuthWorkflowError("InvalidFlow");
    const account = await getClientAccount(
      transaction,
      expectedUserId || candidate.UserId,
    );
    const challenge = await getChallenge(transaction, request.flowId, purpose);
    if (
      !account ||
      !challenge ||
      challenge.UserId !== candidate.UserId ||
      challenge.ConsumedAt ||
      (expectedUserId && challenge.UserId.toLowerCase() !== expectedUserId.toLowerCase())
    ) {
      throw new ClientAuthWorkflowError("InvalidFlow");
    }
    if (
      !account ||
      (purpose === "PasswordSetup" ? !isSetupAccount(account) : !isResetAccount(account))
    ) {
      if (purpose === "PasswordReset" && challenge) {
        await consumeChallenge(transaction, challenge, challenge.UserId);
      }
      return { error: "InvalidFlow" };
    }

    const now = new Date();
    if (isLockedOut(account, now)) return { error: "AttemptsExceeded" };
    const expiresAt = asDate(challenge.ExpiresAt);
    if (!expiresAt || expiresAt <= now) return { error: "Expired" };
    if (isVerified(challenge)) {
      return purpose === "PasswordSetup"
        ? { response: { verified: true, message: "Both verification codes are verified." } }
        : { error: "InvalidOtp" };
    }

    const [emailValid, mobileValid] = await Promise.all([
      challenge.EmailOtpHash ? bcrypt.compare(request.emailOtp, challenge.EmailOtpHash) : false,
      challenge.MobileOtpHash ? bcrypt.compare(request.mobileOtp, challenge.MobileOtpHash) : false,
    ]);
    if (!emailValid || !mobileValid) {
      const failedAttempts = Number(challenge.FailedAttempts || 0) + 1;
      const accountFailedAttempts = Number(account.AccessFailedCount || 0) + 1;
      const accountLocked = Boolean(account.LockoutEnabled) &&
        accountFailedAttempts >= settings.maxAttempts;
      const lockAccount = failedAttempts >= settings.maxAttempts || accountLocked;
      const consumed = lockAccount;
      await execute(
        transaction,
        `UPDATE \`AspNetUsers\`
         SET \`AccessFailedCount\` = ?, \`LockoutEnd\` = ?
         WHERE \`Id\` = ?`,
        [
          lockAccount ? 0 : accountFailedAttempts,
          lockAccount
            ? new Date(now.getTime() + settings.lockoutMinutes * 60 * 1000)
            : account.LockoutEnd,
          account.Id,
        ],
      );
      await execute(
        transaction,
        `UPDATE \`ClientAuthChallenges\`
         SET \`FailedAttempts\` = ?, \`ConsumedAt\` = ?, \`UpdatedAt\` = ?,
             \`UpdatedByUserId\` = ?, \`Version\` = ?
         WHERE \`Id\` = ?`,
        [
          failedAttempts,
          consumed ? now : challenge.ConsumedAt,
          now,
          account.Id,
          crypto.randomBytes(8),
          challenge.Id,
        ],
      );
      return { error: consumed ? "AttemptsExceeded" : "InvalidOtp" };
    }

    let resetToken;
    if (purpose === "PasswordReset") {
      resetToken = crypto.randomBytes(32).toString("base64url");
    }
    await execute(
      transaction,
      `UPDATE \`AspNetUsers\` SET \`AccessFailedCount\` = 0 WHERE \`Id\` = ?`,
      [account.Id],
    );
    await execute(
      transaction,
      `UPDATE \`ClientAuthChallenges\`
       SET \`EmailVerifiedAt\` = ?, \`MobileVerifiedAt\` = ?,
           \`ResetTokenHash\` = ?, \`ResetTokenExpiresAt\` = ?,
           \`UpdatedAt\` = ?, \`UpdatedByUserId\` = ?, \`Version\` = ?
       WHERE \`Id\` = ?`,
      [
        now,
        now,
        resetToken ? crypto.createHash("sha256").update(resetToken).digest("hex").toUpperCase() : null,
        resetToken ? new Date(now.getTime() + settings.expiryMinutes * 60 * 1000) : null,
        now,
        account.Id,
        crypto.randomBytes(8),
        challenge.Id,
      ],
    );
    return {
      response: {
        verified: true,
        message: "Both verification codes are verified.",
        ...(resetToken ? { resetToken } : {}),
      },
    };
  });
  if (result.error) throw new ClientAuthWorkflowError(result.error);
  return result.response;
}

async function verifySetupOtp(userId, request) {
  return verifyOtp(request, "PasswordSetup", userId);
}

async function verifyPasswordResetOtp(request) {
  return verifyOtp(request, "PasswordReset");
}

async function setPassword(request, userId, purpose) {
  if (request.newPassword !== request.confirmNewPassword) {
    throw new ClientAuthWorkflowError("PasswordMismatch");
  }
  const passwordErrors = passwordPolicyErrors(request.newPassword);
  if (passwordErrors.length) throw new ClientAuthWorkflowError("PasswordPolicyRejected");

  await withTransaction(async (transaction) => {
    const candidate = await getChallenge(transaction, request.flowId, purpose, false);
    if (!candidate) throw new ClientAuthWorkflowError("InvalidFlow");
    const account = await getClientAccount(transaction, userId || candidate.UserId);
    const challenge = await getChallenge(transaction, request.flowId, purpose);
    if (
      !account ||
      !challenge ||
      challenge.UserId !== candidate.UserId ||
      challenge.ConsumedAt ||
      (userId && challenge.UserId.toLowerCase() !== userId.toLowerCase())
    ) {
      throw new ClientAuthWorkflowError("InvalidFlow");
    }
    if (
      !account ||
      (purpose === "PasswordSetup" ? !isSetupAccount(account) : !isResetAccount(account))
    ) {
      throw new ClientAuthWorkflowError("InvalidFlow");
    }
    const now = new Date();
    if (!isVerified(challenge)) throw new ClientAuthWorkflowError("InvalidOtp");
    if (purpose === "PasswordSetup") {
      const expiresAt = asDate(challenge.ExpiresAt);
      if (!expiresAt || expiresAt <= now) throw new ClientAuthWorkflowError("Expired");
    } else {
      const expiresAt = asDate(challenge.ResetTokenExpiresAt);
      const tokenHash = request.resetToken
        ? crypto.createHash("sha256").update(request.resetToken).digest("hex").toUpperCase()
        : "";
      if (
        !expiresAt ||
        expiresAt <= now ||
        !/^[0-9A-F]{64}$/.test(challenge.ResetTokenHash || "") ||
        !/^[0-9A-F]{64}$/.test(tokenHash) ||
        !crypto.timingSafeEqual(Buffer.from(challenge.ResetTokenHash, "hex"), Buffer.from(tokenHash, "hex"))
      ) {
        throw new ClientAuthWorkflowError("InvalidFlow");
      }
    }

    const passwordHash = await hashAspNetPassword(request.newPassword);
    await execute(
      transaction,
      `UPDATE \`AspNetUsers\`
       SET \`PasswordHash\` = ?, \`SecurityStamp\` = LOWER(UUID()),
           \`ConcurrencyStamp\` = LOWER(UUID()),
           \`ClientAccountStatus\` = 'Active', \`FirstTimeLogin\` = 0,
           \`MustChangePassword\` = 0, \`TemporaryPasswordExpiresAt\` = NULL,
           \`IsActive\` = 1, \`LockoutEnd\` = NULL, \`AccessFailedCount\` = 0
       WHERE \`Id\` = ?`,
      [passwordHash, account.Id],
    );
    const activeChallengesResult = await execute(
      transaction,
      `SELECT \`Id\` FROM \`ClientAuthChallenges\`
       WHERE \`UserId\` = ? AND \`ConsumedAt\` IS NULL
       FOR UPDATE`,
      [account.Id],
    );
    for (const activeChallenge of getRows(activeChallengesResult)) {
      await consumeChallenge(transaction, activeChallenge, account.Id, now);
    }
    await execute(
      transaction,
      `DELETE FROM \`AspNetUserTokens\`
       WHERE \`UserId\` = ? AND \`LoginProvider\` = 'ERPAurstech.Refresh'`,
      [account.Id],
    );
    await execute(
      transaction,
      `INSERT INTO \`ClientPasswordHistory\`
       (\`Id\`, \`UserId\`, \`ChangedByUserId\`, \`ChangeType\`, \`ChangedAt\`)
       VALUES (UUID(), ?, ?, ?, ?)`,
      [account.Id, account.Id, purpose === "PasswordSetup" ? "FirstLoginSetup" : "PasswordReset", now],
    );
  });
}

async function setSetupPassword(userId, request) {
  return setPassword(request, userId, "PasswordSetup");
}

async function setResetPassword(request) {
  return setPassword(request, null, "PasswordReset");
}

module.exports = {
  ClientAuthWorkflowError,
  GENERIC_RESET_MESSAGE,
  resendPasswordResetOtp: (flowId) => sendPasswordResetOtp(flowId, false),
  sendPasswordResetOtp,
  sendSetupOtp,
  setResetPassword,
  setSetupPassword,
  startPasswordReset,
  verifyPasswordResetOtp,
  verifySetupOtp,
};
