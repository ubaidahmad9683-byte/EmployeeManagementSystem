const ENDPOINT = "https://api.brevo.com/v3/transactionalSMS/send";

function readSettings() {
  const apiKey = process.env.BREVO_API_KEY || "";
  const sender = process.env.BREVO_SMS_SENDER || "";
  const validSender =
    (sender.length > 0 && sender.length <= 11 && /^[A-Za-z0-9]+$/.test(sender)) ||
    (sender.length > 11 && sender.length <= 15 && /^[0-9]+$/.test(sender));
  return apiKey && validSender ? { apiKey, sender } : null;
}

function isConfigured() {
  return readSettings() !== null;
}

async function sendOtp(recipient, otp, purpose, expiryMinutes) {
  const settings = readSettings();
  if (!settings) throw new Error("Brevo SMS delivery is not configured.");

  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "api-key": settings.apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        recipient,
        sender: settings.sender,
        content: `Your ERPAurstech ${purpose === "PasswordSetup" ? "password setup" : "password reset"} code is ${otp}. It expires in ${expiryMinutes} minutes. Do not share this code.`,
        type: "transactional",
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    console.warn("SMS provider request failed while sending a client verification code.");
    throw new Error("Client authentication SMS delivery failed.");
  }

  if (!response.ok) {
    console.warn(`SMS provider returned HTTP ${response.status} for a client verification code.`);
    throw new Error("Client authentication SMS delivery failed.");
  }
}

module.exports = { isConfigured, sendOtp };
