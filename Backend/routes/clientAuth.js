const express = require("express");
const clientAuthController = require("../controllers/clientAuthController");
const authenticateClientSetup = require("../middleware/authenticateClientSetup");

const router = express.Router();
router.post("/login", clientAuthController.login);
router.post("/send-setup-otp", authenticateClientSetup, clientAuthController.sendSetupOtp);
router.post("/verify-setup-otp", authenticateClientSetup, clientAuthController.verifySetupOtp);
router.post("/set-password", authenticateClientSetup, clientAuthController.setSetupPassword);
router.post("/forgot-password", clientAuthController.forgotPassword);
router.post("/send-reset-otp", clientAuthController.sendResetOtp);
router.post("/verify-reset-otp", clientAuthController.verifyResetOtp);
router.post("/reset-password", clientAuthController.resetPassword);
router.post("/resend-otp", clientAuthController.resendOtp);

module.exports = router;
