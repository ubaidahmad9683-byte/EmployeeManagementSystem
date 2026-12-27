const crypto = require("crypto");
const pool = require("../config/database");
const { withTransaction } = require("../utils/transaction");

function isoDate(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function nextProjectCode(rows) {
  const highest = rows.reduce((max, row) => {
    const match = String(row.ProjectCode || "").match(/(\d+)$/);
    return Math.max(max, match ? Number(match[1]) : 0);
  }, 0);
  return `PRJ-${String(highest + 1).padStart(5, "0")}`;
}

function validDate(value) {
  if (value == null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

async function dashboard(req, res, next) {
  try {
    const [[counts]] = await pool.execute(
      `SELECT COUNT(*) AS totalProjects,
              SUM(Status = 'Active') AS activeProjects,
              SUM(Status = 'Completed') AS completedProjects,
              SUM(Status = 'On Hold') AS onHoldProjects,
              SUM(EndDate IS NOT NULL AND EndDate >= UTC_DATE() AND EndDate <= DATE_ADD(UTC_DATE(), INTERVAL 30 DAY)) AS upcomingDeadlines
       FROM Projects`,
    );
    const [[teams]] = await pool.execute(
      "SELECT COUNT(DISTINCT EmployeeId) AS assignedEmployees FROM ProjectTeams WHERE Status = 'Active'",
    );
    res.json({
      totalProjects: Number(counts.totalProjects || 0),
      activeProjects: Number(counts.activeProjects || 0),
      completedProjects: Number(counts.completedProjects || 0),
      onHoldProjects: Number(counts.onHoldProjects || 0),
      assignedEmployees: Number(teams.assignedEmployees || 0),
      upcomingDeadlines: Number(counts.upcomingDeadlines || 0),
    });
  } catch (error) { next(error); }
}

async function options(req, res, next) {
  try {
    const [clients] = await pool.execute("SELECT Id AS id, CompanyName AS name FROM Clients ORDER BY CompanyName");
    const [employees] = await pool.execute(
      `SELECT e.Id AS id, e.EmployeeCode AS employeeCode, e.FullName AS name,
              d.Name AS departmentName, des.Name AS designationName
       FROM Employees e
       LEFT JOIN Departments d ON d.Id = e.DepartmentId
       LEFT JOIN Designations des ON des.Id = e.DesignationId
       ORDER BY e.FullName`,
    );
    res.json({ clients, employees });
  } catch (error) { next(error); }
}

async function clientExists(clientId) {
  const [clients] = await pool.execute("SELECT Id FROM Clients WHERE Id = ? LIMIT 1", [clientId]);
  return clients.length > 0;
}

async function list(req, res, next) {
  try {
    const search = String(req.query.search || "").trim();
    const clientId = String(req.query.clientId || "").trim();
    const status = String(req.query.status || "").trim();
    const managerId = String(req.query.projectManagerId || "").trim();
    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(p.ProjectName LIKE ? OR p.ProjectCode LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }
    if (clientId) { conditions.push("p.ClientId = ?"); params.push(clientId); }
    if (status) { conditions.push("p.Status = ?"); params.push(status); }
    if (managerId) { conditions.push("p.ProjectManagerId = ?"); params.push(managerId); }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [rows] = await pool.execute(
      `SELECT p.Id AS id, p.ProjectCode AS projectCode, p.ProjectName AS projectName,
              p.ClientId AS clientId, c.CompanyName AS clientName,
              p.ProjectManagerId AS projectManagerId, manager.FullName AS projectManagerName,
              p.ProjectType AS projectType, p.Status AS status, p.StartDate AS startDate,
              p.EndDate AS endDate, p.Budget AS budget, p.BillingType AS billingType,
              p.BillCycle AS billingCycle, p.Description AS description,
              (SELECT COUNT(*) FROM ProjectTeams pt WHERE pt.ProjectId = p.Id AND pt.Status = 'Active') AS teamCount
       FROM Projects p
       LEFT JOIN Clients c ON c.Id = p.ClientId
       LEFT JOIN Employees manager ON manager.Id = p.ProjectManagerId
       ${where}
       ORDER BY p.CreatedAt DESC LIMIT 1000`,
      params,
    );
    res.json(rows.map(row => ({
      ...row,
      budget: row.budget == null ? null : Number(row.budget),
      teamCount: Number(row.teamCount || 0),
      startDate: isoDate(row.startDate),
      endDate: isoDate(row.endDate),
    })));
  } catch (error) { next(error); }
}

async function get(req, res, next) {
  try {
    const [projects] = await pool.execute(
      `SELECT p.*, c.CompanyName AS clientName, manager.FullName AS projectManagerName
       FROM Projects p LEFT JOIN Clients c ON c.Id = p.ClientId
       LEFT JOIN Employees manager ON manager.Id = p.ProjectManagerId
       WHERE p.Id = ? LIMIT 1`,
      [req.params.projectId],
    );
    if (!projects.length) return res.status(404).json({ error: "Project not found." });
    const project = projects[0];
    const [team] = await pool.execute(
      `SELECT pt.*, e.EmployeeCode AS employeeCode, e.FullName AS employeeName,
              d.Name AS departmentName, des.Name AS designationName
       FROM ProjectTeams pt
       LEFT JOIN Employees e ON e.Id = pt.EmployeeId
       LEFT JOIN Departments d ON d.Id = e.DepartmentId
       LEFT JOIN Designations des ON des.Id = e.DesignationId
       WHERE pt.ProjectId = ? ORDER BY pt.CreatedAt DESC`,
      [req.params.projectId],
    );
    const [tasks] = await pool.execute("SELECT * FROM ProjectTasks WHERE ProjectId = ? ORDER BY CreatedAt DESC", [req.params.projectId]);
    const [documents] = await pool.execute("SELECT * FROM ProjectDocuments WHERE ProjectId = ? ORDER BY UploadedAt DESC", [req.params.projectId]);
    const [milestones] = await pool.execute("SELECT * FROM ProjectMilestones WHERE ProjectId = ? ORDER BY DueDate", [req.params.projectId]);
    const [activities] = await pool.execute("SELECT * FROM ProjectActivities WHERE ProjectId = ? ORDER BY CreatedAt DESC", [req.params.projectId]);
    res.json({
      id: project.Id,
      projectCode: project.ProjectCode,
      projectName: project.ProjectName,
      clientId: project.ClientId,
      clientName: project.clientName,
      projectManagerId: project.ProjectManagerId,
      projectManagerName: project.projectManagerName,
      projectType: project.ProjectType,
      status: project.Status,
      startDate: isoDate(project.StartDate),
      endDate: isoDate(project.EndDate),
      budget: project.Budget == null ? null : Number(project.Budget),
      billingType: project.BillingType,
      billingCycle: project.BillCycle,
      description: project.Description,
      team,
      tasks,
      documents,
      milestones,
      activities,
    });
  } catch (error) { next(error); }
}

async function create(req, res, next) {
  try {
    const body = req.body || {};
    const projectName = String(body.projectName || "").trim();
    const clientId = String(body.clientId || "").trim();
    if (!projectName || !clientId) return res.status(400).json({ error: "Project name and client are required." });
    if (!(await clientExists(clientId))) return res.status(400).json({ error: "The selected client could not be found." });
    const [codes] = await pool.execute("SELECT ProjectCode FROM Projects ORDER BY ProjectCode DESC LIMIT 100");
    const projectCode = String(body.projectCode || "").trim() || nextProjectCode(codes);
    const id = crypto.randomUUID();
    await withTransaction(pool, async connection => {
      await connection.execute(
        `INSERT INTO Projects
         (Id, ProjectCode, ProjectName, ClientId, ProjectManagerId, ProjectType, Status, StartDate, EndDate,
          Budget, BillingType, BillCycle, Description, CreatedByUserId, CreatedAt, UpdatedAt, Version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), ?)`,
        [id, projectCode, projectName, clientId, body.projectManagerId || null,
         body.projectType || null, body.status || "Draft", body.startDate || null, body.endDate || null,
         body.budget == null || body.budget === "" ? null : Number(body.budget), body.billingType || null,
         body.billingCycle || null, body.description || null, req.user.sub, crypto.randomBytes(8)],
      );
      await connection.execute(
        "INSERT INTO ProjectActivities (Id, ProjectId, Action, Description, ActorUserId, CreatedAt) VALUES (?, ?, 'Created', 'Project created', ?, UTC_TIMESTAMP(6))",
        [crypto.randomUUID(), id, req.user.sub],
      );
    }, "Project creation");
    res.status(201).json({ id, projectCode });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Project code or project already exists." });
    if (error.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "The selected client or project manager could not be found." });
    next(error);
  }
}

async function update(req, res, next) {
  try {
    const body = req.body || {};
    const projectName = String(body.projectName || "").trim();
    const projectCode = String(body.projectCode || "").trim();
    const clientId = String(body.clientId || "").trim();
    const status = String(body.status || "Draft").trim();
    const startDate = body.startDate || null;
    const endDate = body.endDate || null;
    const budget = body.budget == null || body.budget === "" ? null : Number(body.budget);
    if (!projectName || !projectCode || !clientId) {
      return res.status(400).json({ error: "Project name, code, and client are required." });
    }
    if (projectName.length > 180 || projectCode.length > 40) {
      return res.status(400).json({ error: "Project name or code exceeds the allowed length." });
    }
    if (!["Draft", "Active", "On Hold", "Completed", "Cancelled"].includes(status)) {
      return res.status(400).json({ error: "Project status is invalid." });
    }
    if (!validDate(startDate) || !validDate(endDate) || (startDate && endDate && endDate < startDate)) {
      return res.status(400).json({ error: "Project dates must be valid and the end date cannot precede the start date." });
    }
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
      return res.status(400).json({ error: "Project budget must be a non-negative number." });
    }
    if (String(body.projectType || "").length > 80
      || String(body.billingType || "").length > 40
      || String(body.billingCycle || "").length > 40
      || String(body.description || "").length > 4000) {
      return res.status(400).json({ error: "Project details exceed the allowed field lengths." });
    }
    const [existingProjects] = await pool.execute("SELECT Id FROM Projects WHERE Id = ? LIMIT 1", [req.params.projectId]);
    if (!existingProjects.length) return res.status(404).json({ error: "Project not found." });
    if (!(await clientExists(clientId))) return res.status(400).json({ error: "The selected client could not be found." });
    const [duplicateCodes] = await pool.execute(
      "SELECT Id FROM Projects WHERE ProjectCode = ? AND Id <> ? LIMIT 1",
      [projectCode, req.params.projectId],
    );
    if (duplicateCodes.length) return res.status(409).json({ error: "Project code already exists." });
    await withTransaction(pool, async connection => {
      await connection.execute(
        `UPDATE Projects SET ProjectCode=?, ProjectName=?, ClientId=?, ProjectManagerId=?, ProjectType=?, Status=?,
         StartDate=?, EndDate=?, Budget=?, BillingType=?, BillCycle=?, Description=?, UpdatedAt=UTC_TIMESTAMP(6)
         WHERE Id=?`,
        [projectCode, projectName, clientId, body.projectManagerId || null, body.projectType || null,
         status, startDate, endDate, budget,
         body.billingType || null, body.billingCycle || null, body.description || null, req.params.projectId],
      );
      await connection.execute(
        "INSERT INTO ProjectActivities (Id, ProjectId, Action, Description, ActorUserId, CreatedAt) VALUES (?, ?, 'Updated', 'Project updated', ?, UTC_TIMESTAMP(6))",
        [crypto.randomUUID(), req.params.projectId, req.user.sub],
      );
    }, "Project update");
    res.json({ id: req.params.projectId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Project code already exists." });
    if (error.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "The selected client or project manager could not be found." });
    next(error);
  }
}

async function remove(req, res, next) {
  try {
    await pool.execute("DELETE FROM Projects WHERE Id = ?", [req.params.projectId]);
    res.status(204).send();
  } catch (error) { next(error); }
}

async function assignTeam(req, res, next) {
  try {
    const body = req.body || {};
    if (!body.employeeId) return res.status(400).json({ error: "Employee is required." });
    const [active] = await pool.execute(
      "SELECT Id FROM ProjectTeams WHERE ProjectId = ? AND EmployeeId = ? AND Status = 'Active' LIMIT 1",
      [req.params.projectId, body.employeeId],
    );
    if (active.length) return res.status(409).json({ error: "Employee is already actively assigned to this project." });
    await pool.execute(
      `INSERT INTO ProjectTeams
       (Id, ProjectId, EmployeeId, ProjectRole, AllocationPercentage, StartDate, EndDate, ReportingManagerId, Status, CreatedAt, UpdatedAt, Version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), ?)`,
      [crypto.randomUUID(), req.params.projectId, body.employeeId, body.projectRole || null,
       body.allocationPercentage == null ? 100 : Number(body.allocationPercentage),
       body.startDate || null, body.endDate || null, body.reportingManagerId || null, crypto.randomBytes(8)],
    );
    res.status(201).json({ projectId: req.params.projectId, employeeId: body.employeeId });
  } catch (error) { next(error); }
}

async function removeTeam(req, res, next) {
  await pool.execute("UPDATE ProjectTeams SET Status = 'Removed', UpdatedAt = UTC_TIMESTAMP(6) WHERE Id = ? AND ProjectId = ?", [req.params.teamId, req.params.projectId]);
  res.status(204).send();
}

async function createTask(req, res, next) {
  await pool.execute(
    "INSERT INTO ProjectTasks (Id, ProjectId, Title, Description, AssignedToEmployeeId, Status, Priority, DueDate, CreatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))",
    [crypto.randomUUID(), req.params.projectId, req.body.title, req.body.description || null,
     req.body.assignedToEmployeeId || null, req.body.status || "Not Started", req.body.priority || null, req.body.dueDate || null],
  );
  res.status(201).json({ projectId: req.params.projectId });
}

async function createDocument(req, res, next) {
  await pool.execute(
    "INSERT INTO ProjectDocuments (Id, ProjectId, FileName, StorageKey, MediaType, ByteLength, UploadedByUserId, UploadedAt) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))",
    [crypto.randomUUID(), req.params.projectId, req.body.fileName || "Document",
     req.body.storageKey || null, req.body.mediaType || null, req.body.byteLength || null, req.user.sub],
  );
  res.status(201).json({ projectId: req.params.projectId });
}

async function createMilestone(req, res, next) {
  await pool.execute(
    "INSERT INTO ProjectMilestones (Id, ProjectId, Title, DueDate, Status, CreatedAt) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(6))",
    [crypto.randomUUID(), req.params.projectId, req.body.title, req.body.dueDate || null, req.body.status || "Pending"],
  );
  res.status(201).json({ projectId: req.params.projectId });
}

module.exports = { dashboard, options, list, get, create, update, remove, assignTeam, removeTeam, createTask, createDocument, createMilestone };
