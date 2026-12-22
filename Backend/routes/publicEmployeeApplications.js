const express = require("express");
const multer = require("multer");
const c = require("../controllers/employeeOtherController");
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 3 } });
router.post("/", upload.fields([{ name: "resume", maxCount: 1 }, { name: "aadhaarCardPhoto", maxCount: 1 }, { name: "panCardPhoto", maxCount: 1 }]), c.publicApplication);
module.exports = router;
