const nodemailer = require("nodemailer");

function readSettings() {
  const port = Number(process.env.SMTP_PORT || 0);
  const senderAddress = process.env.SMTP_SENDER_ADDRESS || "";
  if (
    !process.env.SMTP_HOST ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^[^@\s]+@[^@\s]+$/.test(senderAddress) ||
    (process.env.SMTP_USER && !process.env.SMTP_PASSWORD)
  ) {
    return null;
  }

  return {
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    username: process.env.SMTP_USER || "",
    password: process.env.SMTP_PASSWORD || "",
    senderAddress,
    senderName: process.env.SMTP_SENDER_NAME || "ERPAurstech",
  };
}

function isConfigured() {
  return readSettings() !== null;
}

async function sendMessage(recipient, subject, text) {
  const settings = readSettings();
  if (!settings) throw new Error("SMTP delivery is not configured.");

  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    ...(settings.username
      ? { auth: { user: settings.username, pass: settings.password } }
      : {}),
  });
  try {
    await transport.sendMail({
      from: { address: settings.senderAddress, name: settings.senderName },
      to: recipient,
      subject,
      text,
    });
  } finally {
    transport.close();
  }
}

module.exports = { isConfigured, sendMessage };
