const express = require("express");
const clientAuthController = require("../controllers/clientAuthController");

const router = express.Router();
router.post("/login", clientAuthController.login);
router.post("/send-setup-otp", clientAuthController.notImplemented);
router.post("/verify-setup-otp", clientAuthController.notImplemented);
router.post("/set-password", clientAuthController.notImplemented);
router.post("/forgot-password", clientAuthController.forgotPassword);
router.post("/send-reset-otp", clientAuthController.notImplemented);
router.post("/verify-reset-otp", clientAuthController.notImplemented);
router.post("/reset-password", clientAuthController.resetPassword);
router.post("/resend-otp", clientAuthController.notImplemented);

module.exports = router;
