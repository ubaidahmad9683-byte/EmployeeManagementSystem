const express = require("express");
const multer = require("multer");
const authenticateJwt = require("../middleware/authenticateJwt");
const clientEnquiries = require("../controllers/clientEnquiriesController");
const clients = require("../controllers/clientsController");
const workspace = require("../controllers/clientWorkspaceController");
const notifications = require("../controllers/notificationsController");
const authorizePermission = require("../middleware/authorizePermission");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 26 * 1024 * 1024, files: 5 } });

router.post("/v1/client-enquiries", upload.fields([
  { name: "AadhaarCardPhoto", maxCount: 1 },
  { name: "PanCardPhoto", maxCount: 1 },
]), clientEnquiries.submit);

router.post("/v1/clients/register", clients.register);
router.put("/v1/clients/draft", upload.fields([
  { name: "CompanyDocuments", maxCount: 5 },
  { name: "SupportingDocuments", maxCount: 5 },
]), clients.saveDraft);
router.post("/v1/clients/draft/resume", clients.resumeDraft);
router.post("/v1/clients/register-with-documents", upload.fields([
  { name: "CompanyDocuments", maxCount: 5 },
  { name: "SupportingDocuments", maxCount: 5 },
]), clients.registerWithDocuments);
router.get("/v1/clients/registration-status", clients.registrationStatus);
router.post("/v1/clients/registration-resubmit", upload.fields([
  { name: "CompanyDocuments", maxCount: 5 },
  { name: "SupportingDocuments", maxCount: 5 },
]), clients.resubmitRegistration);

router.use(authenticateJwt);
router.get("/v1/clients/profile", workspace.profile);
router.get("/v1/clients/approval", workspace.approval);
router.get("/v1/clients/approval/history", workspace.approvalHistory);
router.put("/v1/clients/profile", workspace.updateProfile);
router.get("/v1/clients/requirements", workspace.requirements);
router.post("/v1/clients/requirements", workspace.createRequirement);
router.put("/v1/clients/requirements/:requirementId", workspace.updateRequirement);
router.get("/v1/clients/manpower", workspace.requirements);
router.post("/v1/clients/manpower", workspace.createRequirement);
router.put("/v1/clients/manpower/:requirementId", workspace.updateRequirement);
router.get("/v1/clients/invoices", workspace.invoices);
router.get("/v1/clients/billing", workspace.billing);
router.get("/v1/clients/invoices/:invoiceId/download", workspace.downloadInvoice);
router.get("/v1/clients/safety-slips", workspace.safetySlips);
router.get("/v1/clients/safety-slips/:safetySlipId/download", workspace.downloadSafetySlip);
router.get("/v1/clients/performance", workspace.performance);
router.get("/v1/clients/referrals", workspace.referrals);
router.post("/v1/clients/referrals", workspace.createReferral);
router.put("/v1/clients/referrals/:referralId", workspace.updateReferral);
router.get("/v1/clients/dashboard", clients.dashboard);
router.post("/v1/clients/approval/resubmit", upload.fields([
  { name: "CompanyDocuments", maxCount: 5 },
  { name: "SupportingDocuments", maxCount: 5 },
]), workspace.resubmitApproval);

router.get(
  "/v1/notifications",
  authorizePermission("Notification.Read", "Any"),
  notifications.getRecent,
);
router.post(
  "/v1/notifications/:notificationId/read",
  authorizePermission("Notification.Update", "Any"),
  notifications.markAsRead,
);

module.exports = router;
