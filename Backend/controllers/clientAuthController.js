const authController = require("./authController");

function forgotPassword(req, res) {
  res.status(503).json({
    title: "Client password reset is not available in the Node API.",
    status: 503,
    instance: req.path,
  });
}

function notImplemented(req, res) {
  res.status(503).json({
    title: "Client OTP functionality is not available in the Node API.",
    status: 503,
    detail: "The client OTP flow has not been migrated.",
    instance: req.path,
  });
}

module.exports = {
  login: authController.login,
  forgotPassword,
  notImplemented,
  resetPassword: authController.completePasswordReset,
};
