const smtpMailer = require("./smtpMailer");

function readFrontendBaseUrl() {
  const frontendBaseUrl = process.env.FRONTEND_BASE_URL || "";
  let frontendUrl;
  try {
    frontendUrl = new URL(frontendBaseUrl);
  } catch {
    return null;
  }

  const localDevelopmentUrl =
    process.env.NODE_ENV === "development" &&
    frontendUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(frontendUrl.hostname);
  if (
    (frontendUrl.protocol !== "https:" && !localDevelopmentUrl) ||
    frontendUrl.username ||
    frontendUrl.password
  ) {
    return null;
  }
  return frontendBaseUrl.replace(/\/+$/, "");
}

function isConfigured() {
  return smtpMailer.isConfigured() && readFrontendBaseUrl() !== null;
}

async function sendPasswordResetEmail(recipient, token) {
  const frontendBaseUrl = readFrontendBaseUrl();
  if (!frontendBaseUrl || !smtpMailer.isConfigured()) {
    throw new Error("SMTP password-reset delivery is not configured.");
  }

  const resetUrl = new URL(`${frontendBaseUrl}/password-reset`);
  resetUrl.searchParams.set("email", recipient);
  resetUrl.searchParams.set("token", token);
  await smtpMailer.sendMessage(
    recipient,
    "Reset your ERPAurstech password",
    `Use this one-time link to reset your password. If you did not request this, ignore this email.\n\n${resetUrl.toString()}`,
  );
}

module.exports = { isConfigured, sendPasswordResetEmail };
