const authController = require("./authController");
const clientAuthenticationService = require("../services/clientAuthenticationService");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function problemDetails(req, status, title, extras = {}) {
  return { title, status, instance: req.path, ...extras };
}

function bodyValue(body, camelCase, pascalCase) {
  return body[camelCase] === undefined ? body[pascalCase] : body[camelCase];
}

function validationFailure(req, res, errors) {
  res.status(400).json(problemDetails(req, 400, "One or more validation errors occurred.", {
    type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
    errors,
  }));
}

function validateFlowId(req, res) {
  const value = bodyValue(req.body || {}, "flowId", "FlowId");
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    validationFailure(req, res, { FlowId: ["'Flow Id' must be a valid identifier."] });
    return null;
  }
  return value;
}

function validateOtpRequest(req, res) {
  const body = req.body || {};
  const flowId = bodyValue(body, "flowId", "FlowId");
  const emailOtp = bodyValue(body, "emailOtp", "EmailOtp");
  const mobileOtp = bodyValue(body, "mobileOtp", "MobileOtp");
  const errors = {};
  if (typeof flowId !== "string" || !UUID_PATTERN.test(flowId)) {
    errors.FlowId = ["'Flow Id' must be a valid identifier."];
  }
  if (typeof emailOtp !== "string" || !/^[0-9]{6}$/.test(emailOtp)) {
    errors.EmailOtp = ["'Email Otp' must be a six-digit code."];
  }
  if (typeof mobileOtp !== "string" || !/^[0-9]{6}$/.test(mobileOtp)) {
    errors.MobileOtp = ["'Mobile Otp' must be a six-digit code."];
  }
  if (Object.keys(errors).length) {
    validationFailure(req, res, errors);
    return null;
  }
  return { flowId, emailOtp, mobileOtp };
}

function validateSetPassword(req, res, requireResetToken) {
  const body = req.body || {};
  const flowId = bodyValue(body, "flowId", "FlowId");
  const newPassword = bodyValue(body, "newPassword", "NewPassword");
  const confirmNewPassword = bodyValue(body, "confirmNewPassword", "ConfirmNewPassword");
  const resetToken = bodyValue(body, "resetToken", "ResetToken");
  const errors = {};
  if (typeof flowId !== "string" || !UUID_PATTERN.test(flowId)) {
    errors.FlowId = ["'Flow Id' must be a valid identifier."];
  }
  if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128) {
    errors.NewPassword = ["'New Password' must be between 12 and 128 characters."];
  }
  if (
    typeof confirmNewPassword !== "string" ||
    confirmNewPassword.length < 12 ||
    confirmNewPassword.length > 128
  ) {
    errors.ConfirmNewPassword = ["'Confirm New Password' must be between 12 and 128 characters."];
  }
  if (
    requireResetToken &&
    (typeof resetToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(resetToken))
  ) {
    errors.ResetToken = ["'Reset Token' must be a valid one-time token."];
  } else if (
    resetToken !== undefined &&
    resetToken !== null &&
    (typeof resetToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(resetToken))
  ) {
    errors.ResetToken = ["'Reset Token' must be a valid one-time token."];
  }
  if (Object.keys(errors).length) {
    validationFailure(req, res, errors);
    return null;
  }
  return { flowId, newPassword, confirmNewPassword, resetToken };
}

function workflowFailure(req, res, error) {
  const errors = {
    Unauthorized: [
      401,
      "Client authentication is required.",
      "Sign in again and retry the operation.",
    ],
    InvalidFlow: [
      400,
      "The verification codes are invalid or expired.",
      "Check both codes and try again.",
    ],
    InvalidOtp: [
      400,
      "The verification codes are invalid or expired.",
      "Check both codes and try again.",
    ],
    Expired: [
      400,
      "The verification codes are invalid or expired.",
      "Check both codes and try again.",
    ],
    AttemptsExceeded: [
      400,
      "The verification codes are invalid or expired.",
      "Check both codes and try again.",
    ],
    ResendTooSoon: [
      429,
      "Please wait before requesting new codes.",
      "Try again after the resend cooldown.",
    ],
    DeliveryUnavailable: [
      503,
      "Authentication messages are unavailable.",
      "Configure email and SMS delivery, then try again.",
    ],
    PasswordMismatch: [
      400,
      "The passwords do not match.",
      "Enter the same password in both fields.",
    ],
    PasswordPolicyRejected: [
      400,
      "The password does not meet the account policy.",
      "Use at least 12 characters with uppercase, lowercase, a number, and a symbol.",
    ],
  }[error.code];
  if (!errors) return false;
  console.warn(`Client authentication workflow returned ${error.code} for ${req.path}.`);
  res.status(errors[0]).json(problemDetails(req, errors[0], errors[1], {
    detail: errors[2],
  }));
  return true;
}

async function runWorkflow(req, res, next, work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof clientAuthenticationService.ClientAuthWorkflowError) {
      workflowFailure(req, res, error);
      return;
    }
    return next(error);
  }
}

function sendSetupOtp(req, res, next) {
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.sendSetupOtp(req.user.sub);
    res.json(response);
  });
}

function verifySetupOtp(req, res, next) {
  const request = validateOtpRequest(req, res);
  if (!request) return;
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.verifySetupOtp(req.user.sub, request);
    res.json(response);
  });
}

function setSetupPassword(req, res, next) {
  const request = validateSetPassword(req, res, false);
  if (!request) return;
  return runWorkflow(req, res, next, async () => {
    await clientAuthenticationService.setSetupPassword(req.user.sub, request);
    res.status(204).end();
  });
}

function forgotPassword(req, res, next) {
  const identifier = bodyValue(req.body || {}, "identifier", "Identifier");
  if (typeof identifier !== "string" || !identifier.trim() || identifier.length > 256) {
    validationFailure(req, res, {
      Identifier: ["'Identifier' is required and must be 256 characters or fewer."],
    });
    return;
  }
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.startPasswordReset(identifier);
    res.status(202).json(response);
  });
}

function sendResetOtp(req, res, next) {
  const flowId = validateFlowId(req, res);
  if (!flowId) return;
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.sendPasswordResetOtp(flowId);
    res.status(202).json(response);
  });
}

function verifyResetOtp(req, res, next) {
  const request = validateOtpRequest(req, res);
  if (!request) return;
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.verifyPasswordResetOtp(request);
    res.json(response);
  });
}

function resetPassword(req, res, next) {
  const request = validateSetPassword(req, res, true);
  if (!request) return;
  return runWorkflow(req, res, next, async () => {
    await clientAuthenticationService.setResetPassword(request);
    res.status(204).end();
  });
}

function resendOtp(req, res, next) {
  const flowId = validateFlowId(req, res);
  if (!flowId) return;
  return runWorkflow(req, res, next, async () => {
    const response = await clientAuthenticationService.resendPasswordResetOtp(flowId);
    res.status(202).json(response);
  });
}

module.exports = {
  forgotPassword,
  login: authController.login,
  resendOtp,
  resetPassword,
  sendResetOtp,
  sendSetupOtp,
  setSetupPassword,
  verifyResetOtp,
  verifySetupOtp,
};
