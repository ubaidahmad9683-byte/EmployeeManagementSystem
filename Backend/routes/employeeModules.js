const express = require("express");
const authenticateJwt = require("../middleware/authenticateJwt");
const c = require("../controllers/employeeModulesController");
const router = express.Router();

router.use(authenticateJwt);
router.get("/companies", c.catalogCompanies);
router.get("/positions", c.positionsList);
router.get("/positions/:positionId/employees", c.employeesByPosition);
router.get("/:catalog", c.catalogGetAll);
router.get("/:catalog/:id", c.catalogGetById);
router.post("/:catalog", c.catalogCreate);
router.put("/:catalog/:id", c.catalogUpdate);
router.delete("/:catalog/:id", c.catalogDelete);

module.exports = router;
