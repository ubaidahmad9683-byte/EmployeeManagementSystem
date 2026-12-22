const express = require("express");
const c = require("../controllers/portedController");
const authenticateJwt = require("../middleware/authenticateJwt");
const router = express.Router();
router.use(authenticateJwt);
router.get("/", c.permissionMatrix);
router.put("/:roleName/:permission", c.updatePermission);
module.exports = router;
