const express = require("express");
const authenticateJwt = require("../middleware/authenticateJwt");
const projects = require("../controllers/projectController");
const router = express.Router();

router.use(authenticateJwt);
router.get("/projects/dashboard", projects.dashboard);
router.get("/projects/options", projects.options);
router.get("/projects", projects.list);
router.post("/projects", projects.create);
router.get("/projects/:projectId", projects.get);
router.put("/projects/:projectId", projects.update);
router.delete("/projects/:projectId", projects.remove);
router.post("/projects/:projectId/team", projects.assignTeam);
router.delete("/projects/:projectId/team/:teamId", projects.removeTeam);
router.post("/projects/:projectId/tasks", projects.createTask);
router.post("/projects/:projectId/documents", projects.createDocument);
router.post("/projects/:projectId/milestones", projects.createMilestone);

module.exports = router;
