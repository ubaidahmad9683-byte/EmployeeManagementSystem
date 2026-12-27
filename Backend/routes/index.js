const express = require("express");
const healthController = require("../controllers/healthController");
const router = express.Router();
router.get("/health", healthController.health);
router.get("/v1/migration-status", healthController.migrationStatus);
router.use("/v1/auth", require("./auth"));
router.use("/v1/client-auth", require("./clientAuth"));
router.use("/v1/admin/approvers", require("./adminApprovers"));
router.use("/v1/admin/roles", require("./adminRoles"));
router.use("/v1/admin/users", require("./adminUsers"));
router.use("/v1/admin/modules", require("./adminModules"));
router.use("/v1/admin/permissions", require("./adminPermissions"));
router.use("/v1/permissions", require("./currentPermissions"));
router.use("/v1/admin", require("./adminBilling"));
router.use("/v1/admin", require("./adminBrsWorkflows"));
router.use("/v1/admin/client-management", require("./adminClientManagement"));
router.use("/v1/admin/clients", require("./adminClients"));
router.use("/v1/admin/reports", require("./adminReports"));
router.use("/v1/admin", require("./adminProjects"));
router.use("/v1/admin", require("./adminOperations"));
router.use(require("./clientControllers"));
router.use("/v1/employee-catalogs", require("./employeeModules"));
router.use("/v1/crm", require("./employeeCrm"));
router.use("/v1/crm/employees/:employeeId/passport", require("./employeePassport"));
router.use("/v1/skills", require("./employeeSkills"));
router.use("/v1/employees", require("./employees"));
router.use("/v1/geography", require("./geography"));
router.use("/v1/public-employee-applications", require("./publicEmployeeApplications"));

[
  ["authentication", "auth"],
  ["admin", "admin"],
  ["employees-crm", "crm"],
  ["employees-catalogs", "employee-catalogs"],
  ["skills", "skills"],
  ["clients", "clients"],
  ["public-submissions", "public-employee-applications"],
  ["public-submissions", "client-enquiries"],
  ["billing", "admin/billing"],
  ["billing", "admin/invoices"],
  ["geography", "geography"],
  ["operations", "admin/operations"],
  ["operations", "admin/manpower"],
  ["operations", "admin/jobs"],
  ["reports", "admin/reports"],
  ["brs", "admin/brs"],
  ["notifications", "notifications"],
].forEach(([module, path]) => {
  router.get(`/v1/${path}/migration-status`, healthController.moduleStatus(module));
});

module.exports = router;

