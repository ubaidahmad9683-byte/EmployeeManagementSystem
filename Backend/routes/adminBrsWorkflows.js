const express = require("express");
const c = require("../controllers/portedController");
const u = require("../controllers/utilityController");
const safetySlips = require("../controllers/safetySlipController");
const authenticateJwt = require("../middleware/authenticateJwt");
const authorizePermission = require("../middleware/authorizePermission");
const multer = require("multer");
const router = express.Router();
const referrals = require("../controllers/referralController");
const safetySlipUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter(req, file, callback) {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new Error("Only PDF, JPEG, and PNG safety documents are allowed."));
    }
    callback(null, true);
  },
});
const referralUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const allowed = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    return allowed.includes(file.mimetype)
      ? callback(null, true)
      : callback(new Error("Resume must be PDF, DOC, or DOCX."));
  },
});

function parseSafetySlipDocuments(req, res, next) {
  safetySlipUpload.array("files", 10)(req, res, error => {
    if (!error) return next();
    const status = error.code === "LIMIT_FILE_SIZE" || error.code === "LIMIT_FILE_COUNT" ? 413 : 400;
    return res.status(status).json({ status, title: error.message });
  });
}

function safetyReviewPermission(req, res, next) {
  const status = String(req.body?.status || "");
  if (status === "Rejected") {
    return authorizePermission("SafetySlip.Reject", "All")(req, res, next);
  }
  if (status === "Approved" || status === "Under Inspection") {
    return authorizePermission("SafetySlip.Approve", "All")(req, res, next);
  }
  if (["Pending", "Closed", "Cancelled"].includes(status)) {
    return authorizePermission(["SafetySlip.Create", "SafetySlip.Update"], "All")(req, res, next);
  }
  return res.status(400).json({ status: 400, title: "Choose a valid safety slip status." });
}

router.use(authenticateJwt);
router.get(
  "/safety-slips/options",
  authorizePermission(["SafetySlip.Create", "SafetySlip.Update"], "All"),
  safetySlips.options,
);
router.get(
  "/safety-slips/projects",
  authorizePermission(["SafetySlip.Create", "SafetySlip.Update"], "All"),
  safetySlips.projects,
);
router.get("/safety-slips", authorizePermission("SafetySlip.Read", "All"), safetySlips.list);
router.post("/safety-slips", authorizePermission("SafetySlip.Create", "All"), safetySlips.create);
router.put("/safety-slips/:safetySlipId", authorizePermission("SafetySlip.Update", "All"), safetySlips.update);
router.post(
  "/safety-slips/:safetySlipId/documents",
  authorizePermission(["SafetySlip.Create", "SafetySlip.Update"], "All"),
  parseSafetySlipDocuments,
  safetySlips.uploadDocuments,
);
router.get(
  "/safety-slips/:safetySlipId/documents/:documentId",
  authorizePermission("SafetySlip.Download", "All"),
  safetySlips.downloadDocument,
);
router.get(
  "/safety-slips/:safetySlipId/history",
  authorizePermission("SafetySlip.Read", "All"),
  safetySlips.history,
);
router.post(
  "/safety-slips/:safetySlipId/review",
  safetyReviewPermission,
  safetySlips.review,
);
router.post(
  "/safety-slips/:safetySlipId/document",
  authorizePermission(["SafetySlip.Create", "SafetySlip.Update"], "All"),
  u.uploadDocument,
);
router.get(
  "/safety-slips/:safetySlipId/document",
  authorizePermission("SafetySlip.Download", "All"),
  safetySlips.downloadLegacyDocument,
);
router.get(
  "/safety-slips/:safetySlipId/pdf",
  authorizePermission("SafetySlip.Download", "All"),
  u.safetySlipPdf,
);
router.get("/performance", c.listPerformanceSheets);
router.post("/performance", c.createPerformanceSheet);
router.put("/performance/:performanceSheetId", c.update("PerformanceSheets", "Id"));
router.post("/performance/:performanceSheetId/review", u.statusUpdate("PerformanceSheets", "Id"));
router.get("/referrals", c.listReferrals);
router.get("/referrals/dashboard", authorizePermission("Referral.Read", "All"), referrals.dashboard);
router.post(
  "/referrals",
  authorizePermission("Referral.Create", "All"),
  referralUpload.single("resume"),
  referrals.create,
);
router.put(
  "/referrals/:referralId",
  authorizePermission("Referral.Update", "All"),
  referrals.update,
);
router.delete(
  "/referrals/:referralId",
  authorizePermission("Referral.Delete", "All"),
  referrals.remove,
);
router.post("/referrals/:referralId/review", authorizePermission(["Referral.Update", "Referral.Approve"], "All"), referrals.review);
router.post("/referrals/:referralId/reward", c.insert("ReferralRewards"));
router.put("/referral-rewards/:rewardId", c.update("ReferralRewards", "Id"));
module.exports = router;
