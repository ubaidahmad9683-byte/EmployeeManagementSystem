const express = require("express");
const c = require("../controllers/portedController");
const authenticateJwt = require("../middleware/authenticateJwt");
const authorizeRoles = require("../middleware/authorizeRoles");
const router = express.Router();
router.use(authenticateJwt, authorizeRoles("Super Admin"));
router.get("/", c.permissionMatrix);
router.put("/:roleName/:permission", c.updatePermission);
module.exports = router;
