const express = require("express");
const c = require("../controllers/portedController");
const authenticateJwt = require("../middleware/authenticateJwt");
const router = express.Router();
router.use(authenticateJwt);
router.get("/", c.list("Modules"));
router.get("/:moduleKey", c.getByKey("Modules", "ModuleKey"));
module.exports = router;
