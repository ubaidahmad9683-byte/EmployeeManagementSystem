const express = require("express");
const c = require("../controllers/portedController");
const clients = require("../controllers/adminClientManagementController");
const authenticateJwt = require("../middleware/authenticateJwt");
const multer = require("multer");
const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter(req, file, callback) {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new Error("Only PDF, JPEG, and PNG documents are allowed."));
    }
    callback(null, true);
  },
});
const parseClientDocuments = upload.fields([
  { name: "panCard", maxCount: 1 },
  { name: "aadhaarCard", maxCount: 1 },
  { name: "otherDocuments", maxCount: 3 },
]);

function uploadClientDocuments(req, res, next) {
  parseClientDocuments(req, res, error => {
    if (!error) return next();
    const status = error.code === "LIMIT_FILE_SIZE" || error.code === "LIMIT_FILE_COUNT" ? 413 : 400;
    return res.status(status).json({ status, title: error.message });
  });
}

router.use(authenticateJwt);
router.get("/", clients.list);
router.get("/:clientId", clients.get);
router.post("/", uploadClientDocuments, clients.create);
router.put("/:clientId", clients.update);
router.delete("/:clientId", clients.remove);
router.post("/:clientId/activate", c.activate("Clients", "Id"));
router.post("/:clientId/deactivate", c.deactivate("Clients", "Id"));
router.get("/:clientId/history", c.listBy("ClientApprovalHistory", "ClientId"));
module.exports = router;
