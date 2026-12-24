const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const pool = require("../config/database");

const uploadRoot = process.env.UPLOAD_ROOT || "C:\\ERP\\Uploads";
const projectSiteChoice = "__new__";
const safetyTypes = new Set([
  "General Safety Permit",
  "Work at Height Permit",
  "Electrical Work Permit",
  "Hot Work Permit",
  "Confined Space Entry Permit",
  "Excavation Work Permit",
  "Heavy Equipment Operation",
  "Lifting Operations Permit",
  "Maintenance Work Permit",
  "Chemical Handling Permit",
]);
const priorities = new Set(["Low", "Medium", "High", "Urgent"]);
const riskLevels = new Set(["Low", "Medium", "High", "Critical"]);
const workCategories = new Set([
  "General",
  "Electrical",
  "Work at Height",
  "Hot Work",
  "Confined Space",
  "Excavation",
  "Heavy Equipment",
  "Lifting Operations",
  "Maintenance",
  "Chemical Handling",
]);
const hazardOptions = new Set([
  "Working at height",
  "Electrical exposure",
  "Hot work / fire",
  "Confined space",
  "Excavation or trench",
  "Heavy equipment",
  "Lifting operations",
  "Falling objects",
  "Chemical exposure",
  "Noise exposure",
  "Manual handling",
  "Slips, trips or falls",
]);
const ppeKeys = [
  "helmet",
  "safetyShoes",
  "safetyGloves",
  "safetyGoggles",
  "reflectiveJacket",
  "safetyHarness",
  "respirator",
  "earProtection",
  "fireExtinguisher",
  "firstAidKit",
];
const checklistKeys = [
  "workplaceInspected",
  "emergencyExitAvailable",
  "firstAidAvailable",
  "fireSafetyChecked",
  "electricalSafetyChecked",
  "warningSignsDisplayed",
  "workersBriefed",
];
const documentTypes = new Set([
  "Employee ID Proof",
  "Safety Training Certificate",
  "Risk Assessment Document",
  "Site Inspection Photos",
  "Other Supporting Documents",
]);
const transitions = {
  Draft: ["Pending", "Cancelled"],
  Pending: ["Under Inspection", "Rejected", "Cancelled"],
  "Under Inspection": ["Approved", "Rejected", "Cancelled"],
  Approved: ["Closed"],
  Rejected: ["Pending", "Cancelled"],
};
const allowedMimeTypes = new Map([
  ["application/pdf", [".pdf"]],
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
]);

function problem(res, status, title, errors) {
  return res.status(status).json({
    type: "about:blank",
    title,
    status,
    ...(errors ? { errors } : {}),
  });
}

function text(value) {
  return String(value ?? "").trim();
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function parseJson(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function normalizedInput(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  const ppeChecklist = {};
  for (const key of ppeKeys) ppeChecklist[key] = body.ppeChecklist?.[key] === true;
  const safetyChecklist = {};
  for (const key of checklistKeys) safetyChecklist[key] = text(body.safetyChecklist?.[key]);
  return {
    clientId: text(body.clientId),
    projectSiteId: text(body.projectSiteId),
    projectSiteName: text(body.projectSiteName),
    slipDate: text(body.slipDate || body.documentDate),
    safetyType: text(body.safetyType),
    priority: text(body.priority),
    departmentId: text(body.departmentId),
    workLocation: text(body.workLocation),
    employeeId: text(body.employeeId),
    supervisorEmployeeId: text(body.supervisorEmployeeId),
    workerCount: Number(body.workerCount),
    workDescription: text(body.workDescription),
    workCategory: text(body.workCategory),
    workStartDate: text(body.workStartDate),
    workEndDate: text(body.workEndDate),
    workStartTime: text(body.workStartTime),
    workEndTime: text(body.workEndTime),
    potentialHazards: Array.isArray(body.potentialHazards)
      ? [...new Set(body.potentialHazards.map(text).filter(Boolean))]
      : [],
    riskLevel: text(body.riskLevel),
    safetyPrecautions: text(body.safetyPrecautions),
    ppeChecklist,
    ppeInspectionRemarks: text(body.ppeInspectionRemarks),
    safetyChecklist,
    safetyOfficerEmployeeId: text(body.safetyOfficerEmployeeId),
    managerEmployeeId: text(body.managerEmployeeId),
    remarks: text(body.remarks),
    approvalStatus: text(body.approvalStatus),
  };
}

function validateInput(input) {
  const errors = {};
  const required = [
    ["clientId", "Select a client."],
    ["projectSiteId", "Select or create a project / site."],
    ["slipDate", "Select the slip date."],
    ["safetyType", "Select a safety slip type."],
    ["priority", "Select a priority."],
    ["departmentId", "Select a department."],
    ["workLocation", "Enter the work location."],
    ["employeeId", "Select an employee."],
    ["supervisorEmployeeId", "Select a supervisor."],
    ["workDescription", "Enter the work description."],
    ["workCategory", "Select a work category."],
    ["workStartDate", "Select the work start date."],
    ["workEndDate", "Select the work end date."],
    ["workStartTime", "Select the work start time."],
    ["workEndTime", "Select the work end time."],
    ["riskLevel", "Select a risk level."],
    ["safetyPrecautions", "Enter the safety precautions."],
    ["safetyOfficerEmployeeId", "Select a safety officer."],
    ["managerEmployeeId", "Select a manager."],
  ];
  for (const [key, message] of required) {
    if (!input[key]) errors[key] = [message];
  }
  if (input.projectSiteId === projectSiteChoice && !input.projectSiteName) {
    errors.projectSiteName = ["Enter the new project / site name."];
  }
  if (input.workerCount < 1 || !Number.isInteger(input.workerCount)) {
    errors.workerCount = ["Number of workers must be a positive whole number."];
  }
  if (input.potentialHazards.length === 0 ||
      input.potentialHazards.some(hazard => !hazardOptions.has(hazard))) {
    errors.potentialHazards = ["Select at least one valid potential hazard."];
  }
  if (checklistKeys.some(key => !["Yes", "No", "N/A"].includes(input.safetyChecklist[key]))) {
    errors.safetyChecklist = ["Complete every safety checklist item."];
  }
  if (input.safetyType && !safetyTypes.has(input.safetyType)) {
    errors.safetyType = ["Select a valid safety slip type."];
  }
  if (input.priority && !priorities.has(input.priority)) {
    errors.priority = ["Select a valid priority."];
  }
  if (input.workCategory && !workCategories.has(input.workCategory)) {
    errors.workCategory = ["Select a valid work category."];
  }
  if (input.riskLevel && !riskLevels.has(input.riskLevel)) {
    errors.riskLevel = ["Select a valid risk level."];
  }
  for (const [key, value] of [
    ["slipDate", input.slipDate],
    ["workStartDate", input.workStartDate],
    ["workEndDate", input.workEndDate],
  ]) {
    if (value && !validDate(value)) errors[key] = ["Enter a valid date."];
  }
  if (input.slipDate && !validDate(input.slipDate)) errors.slipDate = ["Enter a valid date."];
  if (input.workStartTime && !validTime(input.workStartTime)) errors.workStartTime = ["Enter a valid time."];
  if (input.workEndTime && !validTime(input.workEndTime)) errors.workEndTime = ["Enter a valid time."];
  if (validDate(input.workStartDate) && validDate(input.workEndDate) &&
      input.workEndDate < input.workStartDate) {
    errors.workEndDate = ["Work end date cannot be before the start date."];
  } else if (input.workStartDate === input.workEndDate && validTime(input.workStartTime) &&
      validTime(input.workEndTime) && input.workEndTime <= input.workStartTime) {
    errors.workEndTime = ["Work end time must be later than the start time."];
  }
  for (const [key, value, maxLength] of [
    ["projectSiteName", input.projectSiteName, 180],
    ["workLocation", input.workLocation, 300],
    ["workDescription", input.workDescription, 2000],
    ["safetyPrecautions", input.safetyPrecautions, 4000],
    ["ppeInspectionRemarks", input.ppeInspectionRemarks, 2000],
    ["remarks", input.remarks, 2000],
  ]) {
    if (value.length > maxLength) errors[key] = [`This field cannot exceed ${maxLength} characters.`];
  }
  if (input.approvalStatus && !["Draft", "Pending"].includes(input.approvalStatus)) {
    errors.approvalStatus = ["New slips must be saved as Draft or submitted for approval."];
  }
  return errors;
}

async function validateReferences(connection, input) {
  const [clients] = await connection.execute("SELECT Id FROM Clients WHERE Id = ? LIMIT 1", [input.clientId]);
  if (!clients.length) return { clientId: ["Select a registered client."] };

  const [departments] = await connection.execute(
    "SELECT Id FROM Departments WHERE Id = ? LIMIT 1",
    [input.departmentId],
  );
  if (!departments.length) return { departmentId: ["Select an available department."] };

  const employeeIds = [...new Set([
    input.employeeId,
    input.supervisorEmployeeId,
    input.safetyOfficerEmployeeId,
    input.managerEmployeeId,
  ])];
  const [employees] = await connection.execute(
    `SELECT Id FROM Employees
     WHERE Id IN (${employeeIds.map(() => "?").join(", ")}) AND EmploymentStatus = 'Active'`,
    employeeIds,
  );
  if (employees.length !== employeeIds.length) {
    return { employeeId: ["Choose active employees for all employee and approval fields."] };
  }
  return null;
}

async function resolveProjectSite(connection, input, userId, postRecordId = null) {
  if (input.projectSiteId && input.projectSiteId !== projectSiteChoice) {
    const [rows] = await connection.execute(
      "SELECT Id FROM PostRecords WHERE Id = ? AND ClientId = ? LIMIT 1",
      [input.projectSiteId, input.clientId],
    );
    if (!rows.length) return { error: "The selected project / site does not belong to this client." };
    return { id: input.projectSiteId };
  }

  const id = crypto.randomUUID();
  await connection.execute(
    `INSERT INTO PostRecords
      (Id, ClientId, Title, Details, CreatedByUserId, CreatedAt)
     VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(6))`,
    [id, input.clientId, input.projectSiteName, input.workDescription, userId],
  );
  return { id, created: true, previousId: postRecordId };
}

function safetyValues(input, status) {
  return {
    DocumentDate: input.slipDate,
    ApprovalStatus: status,
    SafetyType: input.safetyType,
    Priority: input.priority,
    DepartmentId: input.departmentId,
    WorkLocation: input.workLocation,
    EmployeeId: input.employeeId,
    SupervisorEmployeeId: input.supervisorEmployeeId,
    WorkerCount: input.workerCount,
    WorkDescription: input.workDescription,
    WorkCategory: input.workCategory,
    WorkStartDate: input.workStartDate,
    WorkEndDate: input.workEndDate,
    WorkStartTime: input.workStartTime,
    WorkEndTime: input.workEndTime,
    PotentialHazards: JSON.stringify(input.potentialHazards),
    RiskLevel: input.riskLevel,
    SafetyPrecautions: input.safetyPrecautions,
    PpeChecklist: JSON.stringify(input.ppeChecklist),
    PpeInspectionRemarks: input.ppeInspectionRemarks || null,
    SafetyChecklist: JSON.stringify(input.safetyChecklist),
    SafetyOfficerEmployeeId: input.safetyOfficerEmployeeId,
    ManagerEmployeeId: input.managerEmployeeId,
    ValidUntil: input.workEndDate,
    Remarks: input.remarks || null,
  };
}

async function appendHistory(connection, slipId, status, action, actorUserId, reason = null, remarks = null) {
  await connection.execute(
    `INSERT INTO SafetySlipApprovals
      (Id, SafetySlipId, Status, Action, ActorUserId, RejectionReason, Remarks, CreatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))`,
    [crypto.randomUUID(), slipId, status, action, actorUserId, reason, remarks],
  );
}

const listQuery = `
  SELECT s.Id AS id, s.PostRecordId AS projectSiteId, s.EmployeeId AS employeeId,
         s.AttachmentId AS attachmentId, s.SlipNumber AS slipNumber,
         s.DocumentDate AS slipDate, s.ApprovalStatus AS approvalStatus,
         s.CreatedAt AS createdAt, s.CreatedByUserId AS submittedByUserId,
         creator.Email AS submittedBy,
         p.ClientId AS clientId, c.CompanyName AS clientName,
         p.Title AS projectSiteName, p.Details AS projectDetails,
         s.SafetyType AS safetyType, s.Priority AS priority,
         s.DepartmentId AS departmentId, dept.Name AS departmentName,
         s.WorkLocation AS workLocation, e.EmployeeCode AS employeeCode,
         e.FullName AS employeeName, e.MobileNumber AS mobileNumber,
         designation.Name AS designationName,
         employeeDepartment.Name AS employeeDepartmentName,
         s.SupervisorEmployeeId AS supervisorEmployeeId,
         supervisor.FullName AS supervisorName,
         s.WorkerCount AS workerCount, s.WorkDescription AS workDescription,
         s.WorkCategory AS workCategory, s.WorkStartDate AS workStartDate,
         s.WorkEndDate AS workEndDate, s.WorkStartTime AS workStartTime,
         s.WorkEndTime AS workEndTime, s.PotentialHazards AS potentialHazards,
         s.RiskLevel AS riskLevel, s.SafetyPrecautions AS safetyPrecautions,
         s.PpeChecklist AS ppeChecklist, s.PpeInspectionRemarks AS ppeInspectionRemarks,
         s.SafetyChecklist AS safetyChecklist, s.SafetyOfficerEmployeeId AS safetyOfficerEmployeeId,
         safetyOfficer.FullName AS safetyOfficerName,
         s.ManagerEmployeeId AS managerEmployeeId, manager.FullName AS managerName,
         s.ApprovalDate AS approvalDate, s.ApprovedByUserId AS approvedByUserId,
         COALESCE(approvedEmployee.FullName, approver.Email) AS approvedByName,
         s.RejectionReason AS rejectionReason,
         s.ApprovalRemarks AS approvalRemarks, s.ValidUntil AS validUntil, s.Remarks AS remarks
  FROM SafetySlips AS s
  LEFT JOIN PostRecords AS p ON p.Id = s.PostRecordId
  LEFT JOIN Clients AS c ON c.Id = p.ClientId
  LEFT JOIN Employees AS e ON e.Id = s.EmployeeId
  LEFT JOIN Departments AS dept ON dept.Id = s.DepartmentId
  LEFT JOIN Departments AS employeeDepartment ON employeeDepartment.Id = e.DepartmentId
  LEFT JOIN Designations AS designation ON designation.Id = e.DesignationId
  LEFT JOIN Employees AS supervisor ON supervisor.Id = s.SupervisorEmployeeId
  LEFT JOIN Employees AS safetyOfficer ON safetyOfficer.Id = s.SafetyOfficerEmployeeId
  LEFT JOIN Employees AS manager ON manager.Id = s.ManagerEmployeeId
  LEFT JOIN Employees AS approvedEmployee ON approvedEmployee.UserId = s.ApprovedByUserId
  LEFT JOIN AspNetUsers AS creator ON creator.Id = s.CreatedByUserId
  LEFT JOIN AspNetUsers AS approver ON approver.Id = s.ApprovedByUserId`;

function isoDate(value) {
  if (!value) return "";
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function effectiveStatus(status, validUntil) {
  if (status === "Approved") {
    return isoDate(validUntil) < new Date().toISOString().slice(0, 10) ? "Expired" : "Active";
  }
  return status;
}

function normalizeSlipRow(row, documents = []) {
  const approvalStatus = row.approvalStatus;
  return {
    ...row,
    status: effectiveStatus(approvalStatus, row.validUntil),
    documentDate: isoDate(row.slipDate),
    slipDate: isoDate(row.slipDate),
    workStartDate: isoDate(row.workStartDate),
    workEndDate: isoDate(row.workEndDate),
    validUntil: isoDate(row.validUntil),
    potentialHazards: parseJson(row.potentialHazards, []),
    ppeChecklist: parseJson(row.ppeChecklist, {}),
    safetyChecklist: parseJson(row.safetyChecklist, {}),
    documents,
    documentAvailable: Boolean(row.attachmentId || documents.length),
  };
}

async function loadSlips(database, where = "", params = []) {
  const [rows] = await database.execute(`${listQuery} ${where} ORDER BY s.CreatedAt DESC LIMIT 1000`, params);
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);
  const [documents] = await database.execute(
    `SELECT d.Id AS id, d.SafetySlipId AS safetySlipId, d.DocumentType AS documentType,
            f.OriginalFileName AS originalFileName, f.MediaType AS mediaType,
            f.MalwareScanStatus AS scanStatus
     FROM SafetySlipDocuments AS d
     INNER JOIN FileAttachments AS f ON f.Id = d.AttachmentId
     WHERE d.SafetySlipId IN (${ids.map(() => "?").join(", ")})
     ORDER BY f.UploadedAt DESC`,
    ids,
  );
  const documentsBySlip = new Map();
  for (const document of documents) {
    const items = documentsBySlip.get(document.safetySlipId) || [];
    const { safetySlipId, ...item } = document;
    items.push(item);
    documentsBySlip.set(safetySlipId, items);
  }
  return rows.map(row => normalizeSlipRow(row, documentsBySlip.get(row.id) || []));
}

async function list(req, res, next) {
  try {
    res.json(await loadSlips(pool));
  } catch (error) {
    next(error);
  }
}

async function options(req, res, next) {
  try {
    const [[clients], [departments], [employees], [users]] = await Promise.all([
      pool.execute("SELECT Id AS id, CompanyName AS companyName FROM Clients ORDER BY CompanyName"),
      pool.execute("SELECT Id AS id, Name AS name FROM Departments ORDER BY Name"),
      pool.execute(
        `SELECT e.Id AS id, e.EmployeeCode AS employeeCode, e.FullName AS fullName,
                e.MobileNumber AS mobileNumber, e.DepartmentId AS departmentId,
                d.Name AS departmentName, e.DesignationId AS designationId,
                designation.Name AS designationName, e.EmploymentStatus AS employmentStatus
         FROM Employees AS e
         LEFT JOIN Departments AS d ON d.Id = e.DepartmentId
         LEFT JOIN Designations AS designation ON designation.Id = e.DesignationId
         WHERE e.EmploymentStatus = 'Active'
         ORDER BY e.FullName`,
      ),
      pool.execute("SELECT Email FROM AspNetUsers WHERE Id = ? LIMIT 1", [req.user?.sub]),
    ]);
    res.json({
      clients,
      departments,
      employees,
      submittedBy: users[0]?.Email || "",
    });
  } catch (error) {
    next(error);
  }
}

async function projects(req, res, next) {
  const clientId = text(req.query.clientId);
  if (!clientId) return problem(res, 400, "Select a client before loading project sites.");
  try {
    const [rows] = await pool.execute(
      `SELECT Id AS id, Title AS name
       FROM PostRecords
       WHERE ClientId = ?
       ORDER BY Title
       LIMIT 500`,
      [clientId],
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  const input = normalizedInput(req.body);
  const errors = validateInput(input);
  if (Object.keys(errors).length) return problem(res, 400, "Safety slip details are invalid.", errors);
  if (!req.user?.sub) return problem(res, 401, "An authenticated user is required.");

  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;

    const referenceErrors = await validateReferences(connection, input);
    if (referenceErrors) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 400, "Safety slip references are invalid.", referenceErrors);
    }

    const project = await resolveProjectSite(connection, input, req.user.sub);
    if (project.error) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 400, project.error);
    }

    const slipId = crypto.randomUUID();
    const slipNumber = `SS-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const status = input.approvalStatus || "Pending";
    const values = safetyValues(input, status);
    const columns = {
      Id: slipId,
      PostRecordId: project.id,
      SlipNumber: slipNumber,
      CreatedByUserId: req.user.sub,
      ...values,
    };
    const columnNames = Object.keys(columns);
    await connection.execute(
      `INSERT INTO SafetySlips (${columnNames.map(column => `\`${column}\``).join(", ")}, CreatedAt)
       VALUES (${columnNames.map(() => "?").join(", ")}, UTC_TIMESTAMP(6))`,
      Object.values(columns),
    );
    await appendHistory(connection, slipId, status, status === "Draft" ? "DraftCreated" : "Submitted", req.user.sub);
    await connection.commit();
    transactionOpen = false;

    const [slip] = await loadSlips(pool, "WHERE s.Id = ?", [slipId]);
    res.status(201).json(slip);
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "A safety slip number already exists. Try again.");
    next(error);
  } finally {
    connection?.release();
  }
}

async function update(req, res, next) {
  const input = normalizedInput(req.body);
  const errors = validateInput(input);
  if (Object.keys(errors).length) return problem(res, 400, "Safety slip details are invalid.", errors);
  if (!req.user?.sub) return problem(res, 401, "An authenticated user is required.");

  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [current] = await connection.execute(
      "SELECT Id, PostRecordId, ApprovalStatus FROM SafetySlips WHERE Id = ? FOR UPDATE",
      [req.params.safetySlipId],
    );
    if (!current.length) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 404, "Safety slip not found.");
    }
    if (!["Draft", "Pending", "Rejected"].includes(current[0].ApprovalStatus)) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 409, "Only draft, pending or rejected safety slips can be edited.");
    }

    const referenceErrors = await validateReferences(connection, input);
    if (referenceErrors) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 400, "Safety slip references are invalid.", referenceErrors);
    }
    const project = await resolveProjectSite(
      connection,
      input,
      req.user.sub,
      current[0].PostRecordId,
    );
    if (project.error) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 400, project.error);
    }

    const values = safetyValues(input, current[0].ApprovalStatus);
    const entries = Object.entries({ PostRecordId: project.id, ...values });
    await connection.execute(
      `UPDATE SafetySlips SET ${entries.map(([column]) => `\`${column}\` = ?`).join(", ")}
       WHERE Id = ?`,
      [...entries.map(([, value]) => value), req.params.safetySlipId],
    );
    await appendHistory(
      connection,
      req.params.safetySlipId,
      current[0].ApprovalStatus,
      "Updated",
      req.user.sub,
    );
    await connection.commit();
    transactionOpen = false;

    const [slip] = await loadSlips(pool, "WHERE s.Id = ?", [req.params.safetySlipId]);
    res.json(slip);
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    next(error);
  } finally {
    connection?.release();
  }
}

async function review(req, res, next) {
  const status = text(req.body?.status);
  const rejectionReason = text(req.body?.rejectionReason);
  const remarks = text(req.body?.approvalRemarks);
  if (!req.user?.sub) return problem(res, 401, "An authenticated user is required.");
  if (!["Pending", "Under Inspection", "Approved", "Rejected", "Closed", "Cancelled"].includes(status)) {
    return problem(res, 400, "Choose a valid safety slip status.");
  }
  if (status === "Rejected" && !rejectionReason) {
    return problem(res, 400, "A rejection reason is required.", {
      rejectionReason: ["Enter a reason for rejection."],
    });
  }

  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [rows] = await connection.execute(
      "SELECT ApprovalStatus, ValidUntil FROM SafetySlips WHERE Id = ? FOR UPDATE",
      [req.params.safetySlipId],
    );
    if (!rows.length) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 404, "Safety slip not found.");
    }
    const previousStatus = rows[0].ApprovalStatus;
    if (!(transitions[previousStatus] || []).includes(status)) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 409, `Cannot move a ${previousStatus} safety slip to ${status}.`);
    }
    if (status === "Approved" &&
        isoDate(rows[0].ValidUntil) < new Date().toISOString().slice(0, 10)) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 409, "An expired safety slip cannot be approved.");
    }

    await connection.execute(
      `UPDATE SafetySlips
       SET ApprovalStatus = ?,
           ApprovalDate = IF(? IN ('Approved', 'Rejected'), UTC_TIMESTAMP(6), IF(? = 'Pending', NULL, ApprovalDate)),
           ApprovedByUserId = IF(? = 'Approved', ?, IF(? = 'Pending', NULL, ApprovedByUserId)),
           RejectionReason = IF(? = 'Rejected', ?, IF(? = 'Pending', NULL, RejectionReason)),
           ApprovalRemarks = IF(? = 'Pending', NULL, ?)
       WHERE Id = ?`,
      [
        status, status, status, status, req.user.sub, status,
        status, rejectionReason || null, status, status, remarks || null,
        req.params.safetySlipId,
      ],
    );
    await appendHistory(
      connection,
      req.params.safetySlipId,
      status,
      status,
      req.user.sub,
      status === "Rejected" ? rejectionReason : null,
      remarks || null,
    );
    await connection.commit();
    transactionOpen = false;

    const [slip] = await loadSlips(pool, "WHERE s.Id = ?", [req.params.safetySlipId]);
    res.json(slip);
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    next(error);
  } finally {
    connection?.release();
  }
}

async function history(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT h.Action AS action, h.Status AS status, h.CreatedAt AS occurredAt,
              u.Email AS actorEmail, h.RejectionReason AS rejectionReason,
              h.Remarks AS changes
       FROM SafetySlipApprovals AS h
       LEFT JOIN AspNetUsers AS u ON u.Id = h.ActorUserId
       WHERE h.SafetySlipId = ?
       ORDER BY h.CreatedAt DESC
       LIMIT 100`,
      [req.params.safetySlipId],
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
}

function normalizeDocumentTypes(value) {
  if (Array.isArray(value)) return value.map(text);
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(text) : [];
  } catch {
    return [];
  }
}

async function uploadDocuments(req, res, next) {
  const files = Array.isArray(req.files) ? req.files : [];
  const types = normalizeDocumentTypes(req.body?.documentTypes);
  if (!files.length) return problem(res, 400, "Choose at least one safety document.");
  if (types.length !== files.length || types.some(type => !documentTypes.has(type))) {
    return problem(res, 400, "Each uploaded file must have a valid document category.");
  }
  if (files.reduce((total, file) => total + file.size, 0) > 30 * 1024 * 1024) {
    return problem(res, 413, "The combined document size cannot exceed 30 MB.");
  }
  for (const file of files) {
    const expectedExtensions = allowedMimeTypes.get(file.mimetype);
    if (!expectedExtensions ||
        !expectedExtensions.includes(path.extname(path.basename(file.originalname)).toLowerCase())) {
      return problem(res, 400, "Only matching PDF, JPEG or PNG documents are allowed.");
    }
  }
  if (!req.user?.sub) return problem(res, 401, "An authenticated user is required.");

  let connection;
  let transactionOpen = false;
  let databaseCommitted = false;
  const writtenFiles = [];
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [slips] = await connection.execute(
      "SELECT ApprovalStatus, ValidUntil FROM SafetySlips WHERE Id = ? FOR UPDATE",
      [req.params.safetySlipId],
    );
    if (!slips.length) {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 404, "Safety slip not found.");
    }
    if (["Closed", "Cancelled"].includes(slips[0].ApprovalStatus) ||
        effectiveStatus(slips[0].ApprovalStatus, slips[0].ValidUntil) === "Expired") {
      await connection.rollback();
      transactionOpen = false;
      return problem(res, 409, "Documents cannot be added to a closed or expired safety slip.");
    }

    await fs.mkdir(uploadRoot, { recursive: true });
    const savedDocuments = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const attachmentId = crypto.randomUUID();
      const fileName = `${attachmentId}${allowedMimeTypes.get(file.mimetype)[0]}`;
      const filePath = path.join(uploadRoot, fileName);
      await fs.writeFile(filePath, file.buffer, { flag: "wx" });
      writtenFiles.push(filePath);
      await connection.execute(
        `INSERT INTO FileAttachments
          (Id, StorageKey, OriginalFileName, MediaType, ByteLength, UploadedByUserId, UploadedAt, MalwareScanStatus)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6), 'Pending')`,
        [
          attachmentId,
          fileName,
          path.basename(file.originalname),
          file.mimetype,
          file.size,
          req.user.sub,
        ],
      );
      const documentId = crypto.randomUUID();
      await connection.execute(
        `INSERT INTO SafetySlipDocuments
          (Id, SafetySlipId, AttachmentId, DocumentType, CreatedAt)
         VALUES (?, ?, ?, ?, UTC_TIMESTAMP(6))`,
        [documentId, req.params.safetySlipId, attachmentId, types[index]],
      );
      if (index === 0) {
        await connection.execute(
          "UPDATE SafetySlips SET AttachmentId = COALESCE(AttachmentId, ?) WHERE Id = ?",
          [attachmentId, req.params.safetySlipId],
        );
      }
      savedDocuments.push({
        id: documentId,
        documentType: types[index],
        originalFileName: path.basename(file.originalname),
        scanStatus: "Pending",
      });
    }
    await appendHistory(
      connection,
      req.params.safetySlipId,
      slips[0].ApprovalStatus,
      "DocumentsUploaded",
      req.user.sub,
      null,
      `${files.length} document(s) uploaded; malware scanning is pending.`,
    );
    await connection.commit();
    transactionOpen = false;
    databaseCommitted = true;
    res.status(201).json(savedDocuments);
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    let cleanupError;
    if (!databaseCommitted) {
      for (const filePath of writtenFiles) {
        try {
          await fs.rm(filePath, { force: true });
        } catch (fileError) {
          cleanupError ||= fileError;
        }
      }
    }
    if (cleanupError) {
      return next(new AggregateError([error, cleanupError], "Document upload failed and a staged file could not be removed."));
    }
    next(error);
  } finally {
    connection?.release();
  }
}

async function downloadDocument(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT AttachmentId FROM SafetySlipDocuments
       WHERE Id = ? AND SafetySlipId = ? LIMIT 1`,
      [req.params.documentId, req.params.safetySlipId],
    );
    if (!rows.length) return problem(res, 404, "Safety slip document not found.");
    req.params.attachmentId = rows[0].AttachmentId;
    return require("./utilityController").sendAttachment(req, res, next);
  } catch (error) {
    next(error);
  }
}

async function downloadLegacyDocument(req, res, next) {
  try {
    const [rows] = await pool.execute(
      "SELECT AttachmentId FROM SafetySlips WHERE Id = ? LIMIT 1",
      [req.params.safetySlipId],
    );
    if (!rows.length || !rows[0].AttachmentId) return problem(res, 404, "Safety slip document not found.");
    req.params.attachmentId = rows[0].AttachmentId;
    return require("./utilityController").sendAttachment(req, res, next);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  list,
  options,
  projects,
  create,
  update,
  review,
  history,
  uploadDocuments,
  downloadDocument,
  downloadLegacyDocument,
};
