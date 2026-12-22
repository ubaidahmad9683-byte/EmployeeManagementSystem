const express = require("express");
const authenticateJwt = require("../middleware/authenticateJwt");
const c = require("../controllers/employeeOtherController");
const router = express.Router();
router.use(authenticateJwt);
router.post("/register", c.registerEmployee);
module.exports = router;
