const express = require("express");
const authController = require("../controllers/authController");
const authenticateJwt = require("../middleware/authenticateJwt");

const router = express.Router();

router.post("/login", authController.login);
router.post("/refresh", authController.refresh);
router.post("/password-reset/request", authController.requestPasswordReset);
router.post("/password-reset/complete", authController.completePasswordReset);
router.post("/logout", authenticateJwt, authController.logout);

module.exports = router;
