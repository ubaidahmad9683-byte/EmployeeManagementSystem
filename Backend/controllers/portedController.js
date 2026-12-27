const pool = require("../config/database");
const crypto = require("node:crypto");
const { hasReferencingRecords } = require("../utils/referentialIntegrity");
const { rollbackAfterFailure } = require("../utils/transaction");

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
const builtInRoles = new Set([
  "Admin",
  "Super Admin",
  "Manager",
  "HR",
  "Reviewer",
  "Finance",
  "Employee",
  "Operations",
  "Client",
]);
const performanceCriteria = new Set([
  "Attendance",
  "Work Quality",
  "Productivity",
  "Discipline",
  "Communication",
  "Task Completion",
]);
const allowedTables = new Set([
  "Approvers","Employees","AspNetRoles","AspNetUsers","Modules","States","Districts","BillingTaxRules","BillingRecords","Invoices","Payments","AuditLogs",
  "SafetySlips","PerformanceSheets","Referrals","ReferralRewards","Clients","ClientApprovalHistory","ClientDocuments",
  "ClientEnquiries","PublicEmployeeApplications","JobPosts","JobApplications","ManpowerRequirements","EmployeeAssignments","Permissions","RolePermissions"
]);

function tableName(table) {
  if (!allowedTables.has(table) || !identifier.test(table)) throw new Error("Unsupported table");
  return `\`${table}\``;
}

function camelCaseRecord(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/^[A-Z]/, (letter) => letter.toLowerCase()),
      value,
    ]),
  );
}

function asBoolean(value) {
  return value === true || value === 1 || value === "1";
}

function pageNumber(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, maximum)
    : fallback;
}

function isDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function userRolesByIds(userIds) {
  if (!userIds.length) return new Map();
  const placeholders = userIds.map(() => "?").join(", ");
  const [rows] = await pool.execute(
    `SELECT ur.UserId AS userId, r.Name AS roleName
     FROM \`AspNetUserRoles\` AS ur
     INNER JOIN \`AspNetRoles\` AS r ON r.Id = ur.RoleId
     WHERE ur.UserId IN (${placeholders})
     ORDER BY r.Name`,
    userIds,
  );
  const rolesByUser = new Map();
  for (const row of rows) {
    const roles = rolesByUser.get(row.userId) || [];
    roles.push(row.roleName);
    rolesByUser.set(row.userId, roles);
  }
  return rolesByUser;
}

async function listAdminUsers(req, res, next) {
  try {
    const page = pageNumber(req.query.page, 1, 1000000);
    const pageSize = pageNumber(req.query.pageSize, 25, 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const role = String(req.query.role || "").trim();
    const sortColumns = {
      email: "u.Email",
      createdAt: "u.CreatedAt",
      isActive: "u.IsActive",
    };
    const sortColumn = sortColumns[req.query.sortBy] || sortColumns.email;
    const sortDirection = String(req.query.sortDirection).toLowerCase() === "desc"
      ? "DESC"
      : "ASC";
    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(u.Email LIKE ? OR u.PhoneNumber LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }
    if (role) {
      conditions.push(`EXISTS (
        SELECT 1
        FROM \`AspNetUserRoles\` AS filterUr
        INNER JOIN \`AspNetRoles\` AS filterRole ON filterRole.Id = filterUr.RoleId
        WHERE filterUr.UserId = u.Id AND filterRole.Name = ?
      )`);
      params.push(role);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [[countRow]] = await pool.execute(
      `SELECT COUNT(*) AS totalCount FROM \`AspNetUsers\` AS u ${where}`,
      params,
    );
    const [rows] = await pool.execute(
      `SELECT u.Id AS id, u.Email AS email, u.PhoneNumber AS phoneNumber,
              u.IsActive AS isActive, u.CreatedAt AS createdAt
       FROM \`AspNetUsers\` AS u
       ${where}
       ORDER BY ${sortColumn} ${sortDirection}, u.Id
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const rolesByUser = await userRolesByIds(rows.map((row) => row.id));
    const items = rows.map((row) => ({
      ...row,
      isActive: asBoolean(row.isActive),
      roles: rolesByUser.get(row.id) || [],
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRow?.totalCount || 0) });
  } catch (error) {
    next(error);
  }
}

async function getAdminUser(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT Id AS id, Email AS email, PhoneNumber AS phoneNumber,
              IsActive AS isActive, CreatedAt AS createdAt
       FROM \`AspNetUsers\`
       WHERE Id = ?
       LIMIT 1`,
      [req.params.userId],
    );
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    const user = rows[0];
    const rolesByUser = await userRolesByIds([user.id]);
    res.json({
      ...user,
      isActive: asBoolean(user.isActive),
      roles: rolesByUser.get(user.id) || [],
    });
  } catch (error) {
    next(error);
  }
}

async function listAdminRoles(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT r.Id AS id, r.Name AS name,
              COUNT(DISTINCT ur.UserId) AS assignedUserCount,
              COUNT(DISTINCT CASE
                WHEN rp.\`Grant\` <> 'No' THEN rp.PermissionId
              END) AS permissionCount
       FROM \`AspNetRoles\` AS r
       LEFT JOIN \`AspNetUserRoles\` AS ur ON ur.RoleId = r.Id
       LEFT JOIN \`RolePermissions\` AS rp ON rp.RoleId = r.Id
       GROUP BY r.Id, r.Name
       ORDER BY r.Name`,
    );
    res.json(rows.map((row) => ({
      ...row,
      isBuiltIn: builtInRoles.has(row.name),
      assignedUserCount: Number(row.assignedUserCount || 0),
      permissionCount: Number(row.permissionCount || 0),
    })));
  } catch (error) {
    next(error);
  }
}

async function createAdminRole(req, res, next) {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) return res.status(400).json({ error: "Role name is required" });

  const roleId = crypto.randomUUID();
  const normalizedName = name.toUpperCase();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      "INSERT INTO `AspNetRoles` (`Id`, `Name`, `NormalizedName`, `ConcurrencyStamp`) VALUES (?, ?, ?, ?)",
      [roleId, name, normalizedName, crypto.randomUUID()],
    );
    await connection.execute(
      "INSERT INTO `RolePermissions` (`RoleId`, `PermissionId`, `Grant`, `UpdatedAt`) SELECT ?, `Id`, 'No', NOW(6) FROM `Permissions`",
      [roleId],
    );
    await connection.commit();
    res.status(201).json({
      id: roleId,
      name,
      isBuiltIn: builtInRoles.has(name),
      assignedUserCount: 0,
      permissionCount: 0,
    });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "A role with this name already exists" });
    }
    next(error);
  } finally {
    connection.release();
  }
}

async function querySafe(res, next, sql, params = []) {
  try {
    const [rows] = await pool.execute(sql, params);
    res.json(rows.map(camelCaseRecord));
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
    next(error);
  }
}

function list(table) {
  return (req, res, next) => querySafe(res, next, `SELECT * FROM ${tableName(table)} LIMIT 1000`);
}

async function listJobPosts(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT jp.Id AS id, jp.JobTitle AS jobTitle, jp.Description AS description,
              jp.RequiredExperienceYears AS requiredExperienceYears, jp.Location AS location,
              jp.DepartmentId AS departmentId, d.Name AS departmentName,
              jp.DesignationId AS designationId, des.Name AS designationName,
              jp.VacancyCount AS vacancyCount, jp.CompensationDescription AS compensationDescription,
              jp.EmploymentType AS employmentType, jp.RequiredJoiningDate AS requiredJoiningDate,
              jp.Status AS status, jp.PublishedAt AS publishedAt, jp.CreatedAt AS createdAt
       FROM \`JobPosts\` AS jp
       LEFT JOIN \`Departments\` AS d ON d.Id = jp.DepartmentId
       LEFT JOIN \`Designations\` AS des ON des.Id = jp.DesignationId
       ORDER BY jp.CreatedAt DESC
       LIMIT 1000`,
    );
    res.json(rows);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required job posting tables are unavailable" });
    if (error.code === "ER_BAD_FIELD_ERROR") {
      return res.status(503).json({ error: "Run the job posting classification migration before using job management." });
    }
    next(error);
  }
}

function listSafetySlips(req, res, next) {
  return querySafe(
    res,
    next,
    `SELECT s.Id AS id, s.EmployeeId AS employeeId, s.AttachmentId AS attachmentId,
            (s.AttachmentId IS NOT NULL) AS documentAvailable,
            s.SlipNumber AS slipNumber, s.DocumentDate AS documentDate,
            s.ApprovalStatus AS status, s.CreatedAt AS createdAt, u.Email AS createdByEmail,
            p.ClientId AS clientId, p.Title AS title, p.Details AS details,
            c.CompanyName AS clientName
     FROM \`SafetySlips\` AS s
     LEFT JOIN \`PostRecords\` AS p ON p.Id = s.PostRecordId
     LEFT JOIN \`Clients\` AS c ON c.Id = p.ClientId
     LEFT JOIN \`AspNetUsers\` AS u ON u.Id = s.CreatedByUserId
     ORDER BY s.CreatedAt DESC
     LIMIT 1000`,
  );
}

async function listPerformanceSheets(req, res, next) {
  try {
    const [sheets] = await pool.execute(
      `SELECT ps.Id AS id, ps.EmployeeId AS employeeId, e.FullName AS employeeName,
              ps.ClientId AS clientId, ps.PeriodStart AS periodStart,
              ps.PeriodEnd AS periodEnd, ps.Status AS status,
              ps.ManagerComments AS managerComments
       FROM \`PerformanceSheets\` AS ps
       LEFT JOIN \`Employees\` AS e ON e.Id = ps.EmployeeId
       ORDER BY ps.CreatedAt DESC
       LIMIT 1000`,
    );
    if (!sheets.length) return res.json([]);

    const placeholders = sheets.map(() => "?").join(", ");
    const [details] = await pool.execute(
      `SELECT PerformanceSheetId AS performanceSheetId,
              ParameterName AS parameterName, Rating AS rating, Comments AS comments
       FROM \`PerformanceDetails\`
       WHERE PerformanceSheetId IN (${placeholders})`,
      sheets.map((sheet) => sheet.id),
    );
    const detailsBySheet = new Map();
    for (const detail of details) {
      const sheetDetails = detailsBySheet.get(detail.performanceSheetId) || [];
      sheetDetails.push({
        parameterName: detail.parameterName,
        rating: Number(detail.rating),
        comments: detail.comments,
      });
      detailsBySheet.set(detail.performanceSheetId, sheetDetails);
    }
    res.json(sheets.map((sheet) => ({
      ...sheet,
      details: detailsBySheet.get(sheet.id) || [],
    })));
  } catch (error) {
    next(error);
  }
}

async function createPerformanceSheet(req, res, next) {
  const body = req.body || {};
  const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
  const clientId = typeof body.clientId === "string" && body.clientId.trim()
    ? body.clientId.trim()
    : null;
  const periodStart = body.periodStart;
  const periodEnd = body.periodEnd;
  const managerComments = typeof body.managerComments === "string"
    ? body.managerComments.trim() || null
    : null;
  if (!req.user?.sub) return res.status(401).json({ error: "An authenticated user is required." });
  if (!employeeId || !isDateOnly(periodStart) || !isDateOnly(periodEnd) || periodEnd < periodStart) {
    return res.status(400).json({ error: "Employee and a valid performance period are required." });
  }
  if (body.clientId != null && body.clientId !== "" && typeof body.clientId !== "string") {
    return res.status(400).json({ error: "Choose a valid client or project." });
  }
  if (body.managerComments != null && typeof body.managerComments !== "string") {
    return res.status(400).json({ error: "Manager comments must be text." });
  }
  if (managerComments && managerComments.length > 2000) {
    return res.status(400).json({ error: "Manager comments must be 2000 characters or fewer." });
  }
  if (!Array.isArray(body.details) || body.details.length !== performanceCriteria.size) {
    return res.status(400).json({ error: "Provide a rating for each performance criterion." });
  }

  const details = [];
  const seenCriteria = new Set();
  for (const detail of body.details) {
    const parameterName = typeof detail?.parameterName === "string" ? detail.parameterName.trim() : "";
    const rating = Number(detail?.rating);
    const comments = detail?.comments == null || detail.comments === ""
      ? null
      : typeof detail.comments === "string"
        ? detail.comments.trim() || null
        : undefined;
    if (
      !performanceCriteria.has(parameterName)
      || seenCriteria.has(parameterName)
      || !Number.isInteger(rating)
      || rating < 1
      || rating > 5
      || comments === undefined
      || (comments && comments.length > 500)
    ) {
      return res.status(400).json({ error: "Provide a valid rating and remarks for each performance criterion." });
    }
    seenCriteria.add(parameterName);
    details.push({ parameterName, rating, comments });
  }

  const sheetId = crypto.randomUUID();
  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;

    const [employees] = await connection.execute(
      "SELECT Id FROM `Employees` WHERE Id = ? LIMIT 1",
      [employeeId],
    );
    if (!employees.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(400).json({ error: "The selected employee could not be found." });
    }
    if (clientId) {
      const [clients] = await connection.execute(
        "SELECT Id FROM `Clients` WHERE Id = ? LIMIT 1",
        [clientId],
      );
      if (!clients.length) {
        await connection.rollback();
        transactionOpen = false;
        return res.status(400).json({ error: "The selected client or project could not be found." });
      }
    }

    await connection.execute(
      `INSERT INTO \`PerformanceSheets\`
       (Id, EmployeeId, ClientId, PeriodStart, PeriodEnd, Status, ManagerComments, CreatedByUserId, CreatedAt, Version)
       VALUES (?, ?, ?, ?, ?, 'Draft', ?, ?, UTC_TIMESTAMP(6), ?)`,
      [sheetId, employeeId, clientId, periodStart, periodEnd, managerComments, req.user.sub, Buffer.alloc(8)],
    );
    const detailValues = details.flatMap(detail => [
      crypto.randomUUID(),
      sheetId,
      detail.parameterName,
      detail.rating,
      detail.comments,
    ]);
    const detailRows = details.map(() => "(?, ?, ?, ?, ?)").join(", ");
    await connection.execute(
      `INSERT INTO \`PerformanceDetails\`
       (Id, PerformanceSheetId, ParameterName, Rating, Comments)
       VALUES ${detailRows}`,
      detailValues,
    );
    await connection.commit();
    transactionOpen = false;

    res.status(201).json({
      id: sheetId,
      employeeId,
      clientId,
      periodStart,
      periodEnd,
      status: "Draft",
      managerComments,
      details,
    });
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    next(error);
  } finally {
    connection?.release();
  }
}

async function listReferrals(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT r.Id AS id, u.Email AS referrerEmail, r.Category AS category,
              r.ReferredName AS referredName, r.ReferredContact AS referredContact,
              r.CandidateEmail AS candidateEmail, r.AlternativeMobile AS alternativeMobile,
              r.Gender AS gender, r.DateOfBirth AS dateOfBirth,
              r.CurrentLocation AS currentLocation, r.PreferredLocation AS preferredLocation,
              r.HighestQualification AS highestQualification, r.TotalExperience AS totalExperience,
              r.RelevantExperience AS relevantExperience, r.CurrentCompany AS currentCompany,
              r.CurrentCTC AS currentCTC, r.ExpectedCTC AS expectedCTC,
              r.NoticePeriod AS noticePeriod, r.Skills AS skills,
              r.DesignationAppliedFor AS designationAppliedFor, r.JobPosition AS jobPosition,
              r.Details AS details, r.AdditionalComments AS additionalComments,
              r.Status AS status, r.Stage AS stage, r.SubmittedAt AS submittedAt,
              r.ReviewedAt AS reviewedAt, rr.Id AS rewardId, rr.Amount AS rewardAmount,
              rr.CurrencyCode AS rewardCurrencyCode, rr.Status AS rewardStatus,
              rr.ApprovedAt AS rewardApprovedAt, rr.PaidAt AS rewardPaidAt,
              rr.PaymentReference AS rewardPaymentReference
       FROM \`Referrals\` AS r
       INNER JOIN \`AspNetUsers\` AS u ON u.Id = r.ReferrerUserId
       LEFT JOIN \`ReferralRewards\` AS rr ON rr.ReferralId = r.Id
       ORDER BY r.SubmittedAt DESC
       LIMIT 1000`,
    );
    res.json(rows.map((row) => ({
      id: row.id,
      referrerEmail: row.referrerEmail,
      category: row.category,
      referredName: row.referredName,
      referredContact: row.referredContact,
      candidateEmail: row.candidateEmail,
      alternativeMobile: row.alternativeMobile,
      gender: row.gender,
      dateOfBirth: row.dateOfBirth,
      currentLocation: row.currentLocation,
      preferredLocation: row.preferredLocation,
      highestQualification: row.highestQualification,
      totalExperience: row.totalExperience,
      relevantExperience: row.relevantExperience,
      currentCompany: row.currentCompany,
      currentCTC: row.currentCTC,
      expectedCTC: row.expectedCTC,
      noticePeriod: row.noticePeriod,
      skills: row.skills,
      designationAppliedFor: row.designationAppliedFor,
      jobPosition: row.jobPosition,
      details: row.details,
      additionalComments: row.additionalComments,
      status: row.status,
      stage: row.stage,
      submittedAt: row.submittedAt,
      reviewedAt: row.reviewedAt,
      reward: row.rewardId
        ? {
            id: row.rewardId,
            amount: Number(row.rewardAmount),
            currencyCode: row.rewardCurrencyCode,
            status: row.rewardStatus,
            approvedAt: row.rewardApprovedAt,
            paidAt: row.rewardPaidAt,
            paymentReference: row.rewardPaymentReference,
          }
        : null,
    })));
  } catch (error) {
    next(error);
  }
}

function listBy(table, column) {
  if (!identifier.test(column)) throw new Error("Invalid column");
  return (req, res, next) => {
    const value = req.params[Object.keys(req.params).find((key) => key.toLowerCase() === column.toLowerCase())] ||
      req.params[Object.keys(req.params)[0]];
    querySafe(res, next, `SELECT * FROM ${tableName(table)} WHERE \`${column}\` = ? LIMIT 1000`, [value]);
  };
}

function getById(table, column) {
  return async (req, res, next) => {
    try {
      const [rows] = await pool.execute(`SELECT * FROM ${tableName(table)} WHERE \`${column}\` = ? LIMIT 2`, [req.params[Object.keys(req.params)[0]]]);
      if (!rows.length) return res.status(404).json({ error: "Not found" });
      res.json(rows[0]);
    } catch (error) {
      if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
      next(error);
    }
  };
}

async function getClientApplication(req, res, next) {
  try {
    const clientId = req.params.clientId;
    const [rows] = await pool.execute(
      `SELECT c.Id AS clientId, c.ClientCode AS clientCode,
              c.CompanyName AS companyName, c.ContactPersonName AS contactPersonName,
              c.MobileNumber AS mobileNumber, c.Email AS email,
              c.CompanyAddress AS companyAddress, c.GstNumber AS gstNumber,
              c.BusinessCategory AS businessCategory,
              c.RegistrationStatus AS registrationStatus, c.CreatedAt AS registeredAt,
              c.CreatedAt AS createdAt, c.UpdatedAt AS updatedAt,
              c.AssignedReviewerUserId AS assignedReviewerUserId,
              COALESCE(reviewerEmployee.FullName, reviewerUser.Email) AS assignedReviewerName,
              reviewerUser.Email AS assignedReviewerEmail
       FROM \`Clients\` AS c
       LEFT JOIN \`AspNetUsers\` AS reviewerUser ON reviewerUser.Id = c.AssignedReviewerUserId
       LEFT JOIN \`Employees\` AS reviewerEmployee ON reviewerEmployee.UserId = c.AssignedReviewerUserId
       WHERE c.Id = ?
       LIMIT 1`,
      [clientId],
    );
    if (!rows.length) return res.status(404).json({ error: "Not found" });

    const [documents] = await pool.execute(
      `SELECT cd.AttachmentId AS attachmentId, cd.DocumentType AS documentType,
              fa.OriginalFileName AS fileName, fa.MediaType AS mediaType,
              fa.ByteLength AS byteLength, cd.VerificationStatus AS verificationStatus,
              cd.VerifiedByUserId AS verifiedByUserId,
              COALESCE(verifierEmployee.FullName, verifierUser.Email) AS verifiedByName,
              cd.VerifiedAt AS verifiedAt, cd.VerificationRemarks AS remarks,
              fa.MalwareScanStatus AS malwareScanStatus, fa.UploadedAt AS uploadedAt
       FROM \`ClientDocuments\` AS cd
       INNER JOIN \`FileAttachments\` AS fa ON fa.Id = cd.AttachmentId
       LEFT JOIN \`AspNetUsers\` AS verifierUser ON verifierUser.Id = cd.VerifiedByUserId
       LEFT JOIN \`Employees\` AS verifierEmployee ON verifierEmployee.UserId = cd.VerifiedByUserId
       WHERE cd.ClientId = ?
       ORDER BY fa.UploadedAt DESC`,
      [clientId],
    );
    res.json({ ...rows[0], documents });
  } catch (error) {
    next(error);
  }
}

function getByKey(table, column) {
  return (req, res, next) => {
    pool.execute(`SELECT * FROM ${tableName(table)} WHERE \`${column}\` = ? LIMIT 2`, [req.params.moduleKey])
      .then(([rows]) => rows.length ? res.json(rows[0]) : res.status(404).json({ error: "Not found" }))
      .catch((error) => error.code === "ER_NO_SUCH_TABLE"
        ? res.status(503).json({ error: "Required database table is unavailable" })
        : next(error));
  };
}

function insert(table) {
  return async (req, res, next) => {
    const entries = Object.entries(req.body || {}).filter(([key]) => identifier.test(key));
    if (!entries.length) return res.status(400).json({ error: "At least one field is required" });
    const columns = entries.map(([key]) => `\`${key}\``).join(", ");
    const placeholders = entries.map(() => "?").join(", ");
    try {
      const [result] = await pool.execute(`INSERT INTO ${tableName(table)} (${columns}) VALUES (${placeholders})`, entries.map(([, value]) => value));
      res.status(201).json({ id: result.insertId, ...req.body });
    } catch (error) {
      if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
      next(error);
    }
  };
}

const jobPostingStatusValues = new Set(["Draft", "Published", "Closed", "Cancelled"]);
const jobPostingFieldNames = new Set([
  "jobTitle", "description", "requiredExperienceYears", "location", "departmentId",
  "designationId", "vacancyCount", "compensationDescription", "employmentType",
  "requiredJoiningDate", "status",
]);

function normalizeJobPostFields(body, requireCoreFields = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { values: null, error: "Job posting details are required." };
  }
  if (Object.keys(body).some(key => !jobPostingFieldNames.has(key))) {
    return { values: null, error: "The request contains unsupported job posting fields." };
  }
  const has = key => Object.prototype.hasOwnProperty.call(body, key);
  const values = {};
  const textFields = [
    ["jobTitle", "JobTitle", "Job title", 180, requireCoreFields],
    ["description", "Description", "Description", null, requireCoreFields],
    ["location", "Location", "Location", 200, requireCoreFields],
    ["compensationDescription", "CompensationDescription", "Compensation description", 250, false],
    ["employmentType", "EmploymentType", "Employment type", 40, false],
  ];
  for (const [key, column, label, maxLength, required] of textFields) {
    if (!required && !has(key)) continue;
    const raw = body[key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if ((required || ["jobTitle", "description", "location"].includes(key)) && !value) {
      return { values: null, error: `${label} is required.` };
    }
    if (maxLength !== null && value.length > maxLength) {
      return { values: null, error: `${label} must be ${maxLength} characters or fewer.` };
    }
    if (raw != null && typeof raw !== "string") {
      return { values: null, error: `${label} must be text.` };
    }
    values[column] = value || null;
  }

  if (requireCoreFields || has("vacancyCount")) {
    const vacancyCount = Number(body.vacancyCount);
    if (!Number.isSafeInteger(vacancyCount) || vacancyCount < 1) {
      return { values: null, error: "Vacancy count must be a positive whole number." };
    }
    values.VacancyCount = vacancyCount;
  }
  if (requireCoreFields || has("requiredExperienceYears")) {
    const rawExperience = body.requiredExperienceYears;
    const experience = rawExperience == null || rawExperience === "" ? null : Number(rawExperience);
    if (experience !== null && (!Number.isFinite(experience) || experience < 0 || experience > 999.99)) {
      return { values: null, error: "Required experience must be between 0 and 999.99 years." };
    }
    values.RequiredExperienceYears = experience;
  }
  for (const [key, column, label] of [
    ["departmentId", "DepartmentId", "Department"],
    ["designationId", "DesignationId", "Designation"],
  ]) {
    if (!has(key) && !requireCoreFields) continue;
    const value = body[key] == null ? "" : body[key];
    if (typeof value !== "string") return { values: null, error: `Choose a valid ${label.toLowerCase()}.` };
    values[column] = value.trim() || null;
  }
  if (requireCoreFields || has("requiredJoiningDate")) {
    const value = body.requiredJoiningDate == null || body.requiredJoiningDate === ""
      ? null
      : body.requiredJoiningDate;
    if (value !== null && !isDateOnly(value)) {
      return { values: null, error: "Choose a valid required joining date." };
    }
    values.RequiredJoiningDate = value;
  }
  if (has("status")) {
    if (typeof body.status !== "string" || !jobPostingStatusValues.has(body.status)) {
      return { values: null, error: "Choose a valid job posting status." };
    }
    values.Status = body.status;
  }
  if (Object.keys(values).length === 0) {
    return { values: null, error: "At least one job posting field is required." };
  }
  return { values, error: null };
}

async function validateJobPostCatalogReferences(values) {
  for (const [column, table, label] of [
    ["DepartmentId", "Departments", "department"],
    ["DesignationId", "Designations", "designation"],
  ]) {
    const id = values[column];
    if (!id) continue;
    const [rows] = await pool.execute(`SELECT Id FROM \`${table}\` WHERE Id = ? LIMIT 1`, [id]);
    if (!rows.length) return `The selected ${label} could not be found.`;
  }
  return null;
}

async function createJobPost(req, res, next) {
  try {
    const { values, error } = normalizeJobPostFields(req.body || {}, true);
    if (error) return res.status(400).json({ error });
    const referenceError = await validateJobPostCatalogReferences(values);
    if (referenceError) return res.status(400).json({ error: referenceError });

    const id = crypto.randomUUID();
    await pool.execute(
      `INSERT INTO \`JobPosts\`
       (Id, JobTitle, Description, RequiredExperienceYears, Location, DepartmentId, DesignationId, VacancyCount,
        CompensationDescription, EmploymentType, RequiredJoiningDate, Status, PublishedAt,
        CreatedByUserId, CreatedAt, Version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        values.JobTitle,
        values.Description,
        values.RequiredExperienceYears,
        values.Location,
        values.DepartmentId,
        values.DesignationId,
        values.VacancyCount,
        values.CompensationDescription ?? null,
        values.EmploymentType ?? null,
        values.RequiredJoiningDate,
        "Draft",
        null,
        req.user.sub,
        new Date(),
        crypto.randomBytes(8),
      ],
    );
    res.status(201).json({
      id,
      jobTitle: values.JobTitle,
      description: values.Description,
      requiredExperienceYears: values.RequiredExperienceYears,
      location: values.Location,
      departmentId: values.DepartmentId,
      designationId: values.DesignationId,
      vacancyCount: values.VacancyCount,
      compensationDescription: values.CompensationDescription ?? null,
      employmentType: values.EmploymentType ?? null,
      requiredJoiningDate: values.RequiredJoiningDate,
      status: "Draft",
    });
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
    if (error.code === "ER_BAD_FIELD_ERROR") {
      return res.status(503).json({ error: "Run the job posting classification migration before using job management." });
    }
    next(error);
  }
}

async function updateJobPost(req, res, next) {
  try {
    const { values, error } = normalizeJobPostFields(req.body || {});
    if (error) return res.status(400).json({ error });
    const referenceError = await validateJobPostCatalogReferences(values);
    if (referenceError) return res.status(400).json({ error: referenceError });
    const [existing] = await pool.execute(
      "SELECT Id FROM `JobPosts` WHERE Id = ? LIMIT 1",
      [req.params.jobId],
    );
    if (!existing.length) return res.status(404).json({ error: "Job posting not found." });
    const entries = Object.entries(values);
    const set = entries.map(([column]) => `\`${column}\` = ?`).join(", ");
    await pool.execute(
      `UPDATE \`JobPosts\` SET ${set} WHERE Id = ?`,
      [...entries.map(([, value]) => value), req.params.jobId],
    );
    res.json({ id: req.params.jobId, ...req.body });
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required job posting tables are unavailable" });
    if (error.code === "ER_BAD_FIELD_ERROR") {
      return res.status(503).json({ error: "Run the job posting classification migration before using job management." });
    }
    next(error);
  }
}

async function removeJobPost(req, res, next) {
  try {
    const [jobs] = await pool.execute(
      "SELECT Id FROM `JobPosts` WHERE Id = ? LIMIT 1",
      [req.params.jobId],
    );
    if (!jobs.length) return res.status(404).json({ error: "Job posting not found." });
    const [[applicationCount]] = await pool.execute(
      "SELECT COUNT(*) AS total FROM `JobApplications` WHERE JobPostId = ?",
      [req.params.jobId],
    );
    if (Number(applicationCount?.total || 0) > 0) {
      return res.status(409).json({
        error: "This job posting cannot be deleted while applications are linked to it.",
      });
    }
    const [result] = await pool.execute(
      "DELETE FROM `JobPosts` WHERE Id = ?",
      [req.params.jobId],
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Job posting not found." });
    res.status(204).send();
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required job posting tables are unavailable" });
    if (error.code === "ER_ROW_IS_REFERENCED_2" || error.code === "ER_ROW_IS_REFERENCED") {
      return res.status(409).json({
        error: "This job posting cannot be deleted while related records are linked to it.",
      });
    }
    next(error);
  }
}

function insertFor(table, column) {
  return async (req, res, next) => {
    const body = { ...req.body, [column]: req.params[Object.keys(req.params)[0]] };
    const entries = Object.entries(body).filter(([key]) => identifier.test(key));
    const columns = entries.map(([key]) => `\`${key}\``).join(", ");
    const placeholders = entries.map(() => "?").join(", ");
    try {
      const [result] = await pool.execute(`INSERT INTO ${tableName(table)} (${columns}) VALUES (${placeholders})`, entries.map(([, value]) => value));
      res.status(201).json({ id: result.insertId, ...body });
    } catch (error) {
      if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
      next(error);
    }
  };
}

function update(table, column) {
  return async (req, res, next) => {
    const entries = Object.entries(req.body || {}).filter(([key]) => identifier.test(key));
    if (!entries.length) return res.status(400).json({ error: "At least one field is required" });
    const set = entries.map(([key]) => `\`${key}\` = ?`).join(", ");
    const id = req.params[Object.keys(req.params)[0]];
    try {
      const [result] = await pool.execute(`UPDATE ${tableName(table)} SET ${set} WHERE \`${column}\` = ?`, [...entries.map(([, value]) => value), id]);
      if (!result.affectedRows) return res.status(404).json({ error: "Not found" });
      res.json({ ...req.body });
    } catch (error) {
      if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
      next(error);
    }
  };
}

function remove(table, column) {
  return async (req, res, next) => {
    try {
      const [result] = await pool.execute(`DELETE FROM ${tableName(table)} WHERE \`${column}\` = ?`, [req.params[Object.keys(req.params)[0]]]);
      if (!result.affectedRows) return res.status(404).json({ error: "Not found" });
      res.status(204).send();
    } catch (error) {
      if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Required database table is unavailable" });
      next(error);
    }
  };
}

async function listClientEnquiries(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const location = String(req.query.location || "").trim();
    const requirementAvailable = req.query.requirementAvailable;

    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(CompanyName LIKE ? OR ContactPersonName LIKE ? OR Email LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (location) {
      conditions.push("Location = ?");
      params.push(location);
    }
    if (requirementAvailable !== undefined && requirementAvailable !== "") {
      conditions.push("RequirementAvailable = ?");
      params.push(String(requirementAvailable).toLowerCase() === "true" ? 1 : 0);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [[countRow]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM \`ClientEnquiries\` ${where}`,
      params,
    );

    const [rows] = await pool.execute(
      `SELECT Id, CompanyType, OtherCompanyType, CompanyName, Location,
              ContactPersonName, ContactPersonPosition, ContactNumber, Email,
              RequirementAvailable, SubmittedAt, AadhaarCardAttachmentId, PanCardAttachmentId
       FROM \`ClientEnquiries\` ${where}
       ORDER BY SubmittedAt DESC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );

    const ids = rows.map((row) => row.Id).filter(Boolean);
    let requirements = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const [requirementRows] = await pool.execute(
        `SELECT Id, ClientEnquiryId, Category, OtherCategory, Quantity,
                WorkingShift, WorkingHours, SalaryRange, ExperienceRequirement
         FROM \`Requirements\`
         WHERE ClientEnquiryId IN (${placeholders})`,
        ids,
      );
      requirements = requirementRows;
    }

    const items = rows.map((row) => ({
      id: row.Id,
      companyType: row.CompanyType,
      otherCompanyType: row.OtherCompanyType,
      companyName: row.CompanyName,
      location: row.Location,
      contactPersonName: row.ContactPersonName,
      contactPersonPosition: row.ContactPersonPosition,
      contactNumber: row.ContactNumber,
      email: row.Email,
      requirementAvailable: Boolean(row.RequirementAvailable),
      submittedAt: row.SubmittedAt,
      hasAadhaarCardPhoto: Boolean(row.AadhaarCardAttachmentId),
      hasPanCardPhoto: Boolean(row.PanCardAttachmentId),
      requirements: requirements
        .filter((requirement) => requirement.ClientEnquiryId === row.Id)
        .map((requirement) => ({
          id: requirement.Id,
          category: requirement.Category,
          otherCategory: requirement.OtherCategory,
          quantity: Number(requirement.Quantity || 0),
          workingShift: requirement.WorkingShift,
          workingHours: Number(requirement.WorkingHours || 0),
          salaryRange: requirement.SalaryRange,
          experienceRequirement: requirement.ExperienceRequirement,
        })),
    }));

    res.json({ items, page, pageSize, totalCount: Number(countRow?.total || 0) });
  } catch (error) { next(error); }
}

async function listClientEnquiryLocations(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT DISTINCT Location AS location
       FROM \`ClientEnquiries\`
       WHERE Location IS NOT NULL AND TRIM(Location) <> ''
       ORDER BY Location`,
    );
    res.json(rows.map((row) => row.location));
  } catch (error) {
    next(error);
  }
}

async function listEmployeeApplications(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const experienceType = String(req.query.experienceType || "").trim();
    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(FullName LIKE ? OR Email LIKE ? OR ContactNumber LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (experienceType) {
      conditions.push("ExperienceType = ?");
      params.push(experienceType);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [[countRow]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM \`PublicEmployeeApplications\` ${where}`,
      params,
    );
    const [rows] = await pool.execute(
      `SELECT * FROM \`PublicEmployeeApplications\` ${where}
       ORDER BY SubmittedAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const ids = rows.map((row) => row.Id).filter(Boolean);
    let interests = [];
    let locations = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const [interestRows] = await pool.execute(
        `SELECT ApplicationId, InterestName FROM PublicEmployeeApplicationInterests WHERE ApplicationId IN (${placeholders})`,
        ids,
      );
      const [locationRows] = await pool.execute(
        `SELECT ApplicationId, LocationName FROM PublicEmployeeApplicationLocations WHERE ApplicationId IN (${placeholders})`,
        ids,
      );
      interests = interestRows;
      locations = locationRows;
    }
    const items = rows.map((row) => ({
      id: row.Id,
      fullName: row.FullName,
      dateOfBirth: row.DateOfBirth,
      gender: row.Gender,
      contactNumber: row.ContactNumber,
      email: row.Email,
      address: row.Address,
      qualification: row.Qualification,
      experienceType: row.ExperienceType,
      experienceYears: row.ExperienceYears,
      experienceMonths: row.ExperienceMonths,
      recentSalary: row.RecentSalary,
      expectedSalary: row.ExpectedSalary,
      submittedAt: row.SubmittedAt,
      interestedIn: interests.filter((item) => item.ApplicationId === row.Id).map((item) => item.InterestName),
      preferredLocations: locations.filter((item) => item.ApplicationId === row.Id).map((item) => item.LocationName),
      resumeFileName: row.ResumeFileName,
      hasAadhaarCardPhoto: false,
      hasPanCardPhoto: false,
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRow?.total || 0) });
  } catch (error) { next(error); }
}

async function createInvoice(req, res, next) {
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    const body = req.body || {};
    const billingRecordId = String(body.billingRecordId || "");
    if (!billingRecordId || !body.invoiceDate || !body.dueDate) {
      return res.status(400).json({ error: "Billing record, invoice date, and due date are required." });
    }
    if (body.dueDate < body.invoiceDate) {
      return res.status(400).json({ error: "Due date must not be before invoice date." });
    }

    await connection.beginTransaction();
    transactionOpen = true;
    const [billingRows] = await connection.execute(
      "SELECT * FROM `BillingRecords` WHERE Id = ? LIMIT 1",
      [billingRecordId],
    );
    if (!billingRows.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(400).json({ error: "The selected billing record could not be found." });
    }
    const billing = billingRows[0];
    const [clientRows] = await connection.execute(
      "SELECT Id, CompanyName, CompanyAddress, GSTNumber FROM `Clients` WHERE Id = ? LIMIT 1",
      [billing.ClientId],
    );
    const client = clientRows[0] || {};
    const lines = Array.isArray(body.lines) && body.lines.length
      ? body.lines
      : [{
          serviceName: "Billing Services",
          description: billing.ServiceDescription || "Billing services",
          quantity: 1,
          unit: "Unit",
          unitRate: Number(billing.GrandTotal || 0),
          discountAmount: 0,
          taxRuleId: body.taxRuleId || billing.TaxRuleId || null,
        }];
    let subtotal = 0;
    let discountTotal = 0;
    const taxRate = Number(billing.IntegratedTaxPercentage || 0)
      || Number(billing.CentralTaxPercentage || 0) + Number(billing.StateTaxPercentage || 0);
    const calculatedLines = lines.map((line, index) => {
      const quantity = Number(line.quantity || 0);
      const unitRate = Number(line.unitRate || 0);
      const discount = Number(line.discountAmount || 0);
      const lineSubtotal = quantity * unitRate;
      subtotal += lineSubtotal;
      discountTotal += discount;
      const taxable = Math.max(0, lineSubtotal - discount);
      const lineTax = taxable * taxRate / 100;
      return {
        ...line,
        index,
        quantity,
        unitRate,
        discount,
        lineSubtotal,
        lineTax,
        lineTotal: taxable + lineTax,
      };
    });
    const taxableAmount = Math.max(0, subtotal - discountTotal);
    const taxTotal = taxableAmount * taxRate / 100;
    const totalAmount = taxableAmount + taxTotal;
    const integratedTax = Number(billing.IntegratedTaxPercentage || 0);
    const cgstAmount = integratedTax > 0 ? 0 : taxTotal / 2;
    const sgstAmount = integratedTax > 0 ? 0 : taxTotal / 2;
    const igstAmount = integratedTax > 0 ? taxTotal : 0;
    const [countRows] = await connection.execute("SELECT COUNT(*) AS total FROM `Invoices`");
    const invoiceNumber = `INV-${new Date().getUTCFullYear()}-${String(Number(countRows[0]?.total || 0) + 1).padStart(6, "0")}`;
    const invoiceId = crypto.randomUUID();

    await connection.execute(
      `INSERT INTO \`Invoices\`
       (Id, InvoiceNumber, ClientId, BillingRecordId, InvoiceDate, DueDate, PeriodStart, PeriodEnd,
        CurrencyCode, ClientAddressSnapshot, ClientGstNumberSnapshot, PlaceOfSupply, InvoiceType,
        TaxRuleId, TaxRuleNameSnapshot, TaxRuleCodeSnapshot, SellerStateCodeSnapshot,
        CentralTaxPercentage, StateTaxPercentage, IntegratedTaxPercentage, Subtotal, TaxTotal,
        DiscountTotal, TaxableAmount, CgstAmount, SgstAmount, IgstAmount, TotalAmount, Status,
        CreatedByUserId, CreatedAt, Version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoiceId,
        invoiceNumber,
        billing.ClientId,
        billingRecordId,
        body.invoiceDate,
        body.dueDate,
        billing.PeriodStart,
        billing.PeriodEnd,
        String(body.currencyCode || billing.CurrencyCode || "INR"),
        client.CompanyAddress || "",
        client.GSTNumber || null,
        String(body.placeOfSupply || billing.PlaceOfSupply || ""),
        String(body.invoiceType || "Tax Invoice"),
        body.taxRuleId || billing.TaxRuleId || null,
        billing.TaxRuleNameSnapshot || null,
        billing.TaxRuleCodeSnapshot || null,
        billing.SellerStateCodeSnapshot || null,
        Number(billing.CentralTaxPercentage || 0),
        Number(billing.StateTaxPercentage || 0),
        Number(billing.IntegratedTaxPercentage || 0),
        subtotal,
        taxTotal,
        discountTotal,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        totalAmount,
        "Draft",
        req.user.sub,
        new Date(),
        Buffer.alloc(8),
      ],
    );

    for (const line of calculatedLines) {
      const lineIntegratedTax = Number(billing.IntegratedTaxPercentage || 0);
      const lineCgstAmount = lineIntegratedTax > 0 ? 0 : line.lineTax / 2;
      const lineSgstAmount = lineIntegratedTax > 0 ? 0 : line.lineTax / 2;
      const lineIgstAmount = lineIntegratedTax > 0 ? line.lineTax : 0;
      await connection.execute(
        `INSERT INTO \`InvoiceDetails\`
         (Id, InvoiceId, ServiceName, Description, Quantity, Unit, SortOrder, UnitRate,
          DiscountAmount, TaxRuleId, TaxRuleNameSnapshot, TaxRuleCodeSnapshot, TaxRate,
          CentralTaxPercentage, StateTaxPercentage, IntegratedTaxPercentage, LineSubtotal,
          LineTax, CgstAmount, SgstAmount, IgstAmount, LineTotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          invoiceId,
          String(line.serviceName || "Billing Service").slice(0, 160),
          String(line.description || "").slice(0, 500),
          line.quantity,
          String(line.unit || "Unit").slice(0, 32),
          line.index,
          line.unitRate,
          line.discount,
          line.taxRuleId || null,
          taxRate,
          Number(billing.CentralTaxPercentage || 0),
          Number(billing.StateTaxPercentage || 0),
          Number(billing.IntegratedTaxPercentage || 0),
          line.lineSubtotal,
          line.lineTax,
          lineCgstAmount,
          lineSgstAmount,
          lineIgstAmount,
          line.lineTotal,
        ],
      );
    }
    await connection.commit();
    transactionOpen = false;
    res.status(201).json({
      id: invoiceId,
      invoiceNumber,
      clientId: billing.ClientId,
      clientName: client.CompanyName || "",
      billingRecordId,
      invoiceDate: body.invoiceDate,
      dueDate: body.dueDate,
      currencyCode: String(body.currencyCode || billing.CurrencyCode || "INR"),
      subtotal,
      taxTotal,
      discountTotal,
      totalAmount,
      status: "Draft",
    });
  } catch (error) {
    if (transactionOpen) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Invoice creation");
      if (rollbackError) return next(rollbackError);
    }
    console.error("Create billing failed:", error.code || error.name, error.message);
    next(error);
  } finally {
    connection.release();
  }
}

async function listInvoices(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const clientId = String(req.query.clientId || "").trim();
    const fromDate = String(req.query.fromDate || "").trim();
    const toDate = String(req.query.toDate || "").trim();
    const isIsoDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
    };
    if ((fromDate && !isIsoDate(fromDate)) || (toDate && !isIsoDate(toDate))) {
      return res.status(400).json({ error: "Invoice date filters must use YYYY-MM-DD." });
    }
    if (fromDate && toDate && fromDate > toDate) {
      return res.status(400).json({ error: "From date cannot be later than to date." });
    }

    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(i.InvoiceNumber LIKE ? OR c.CompanyName LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status) {
      conditions.push("i.Status = ?");
      params.push(status);
    }
    if (clientId) {
      conditions.push("i.ClientId = ?");
      params.push(clientId);
    }
    if (fromDate) {
      conditions.push("DATE(i.InvoiceDate) >= ?");
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push("DATE(i.InvoiceDate) <= ?");
      params.push(toDate);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const sortBy = String(req.query.sortBy || "newest");
    const orderBy = sortBy === "amount-high"
      ? "i.TotalAmount DESC, i.InvoiceDate DESC"
      : sortBy === "amount-low"
        ? "i.TotalAmount ASC, i.InvoiceDate DESC"
        : "i.InvoiceDate DESC, i.Id DESC";
    const [[countRow]] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM \`Invoices\` i
       LEFT JOIN \`Clients\` c ON c.Id = i.ClientId
       ${where}`,
      params,
    );
    const [rows] = await pool.execute(
      `SELECT i.*, c.CompanyName AS ClientName,
              b.BillingNumber AS BillingNumber,
              COALESCE(p.PaidAmount, 0) AS PaidAmount
       FROM \`Invoices\` i
       LEFT JOIN \`Clients\` c ON c.Id = i.ClientId
       LEFT JOIN \`BillingRecords\` b ON b.Id = i.BillingRecordId
       LEFT JOIN (
         SELECT InvoiceId, SUM(Amount) AS PaidAmount
         FROM \`Payments\`
         GROUP BY InvoiceId
       ) p ON p.InvoiceId = i.Id
       ${where}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      id: row.Id,
      invoiceNumber: row.InvoiceNumber,
      clientId: row.ClientId,
      clientName: row.ClientName || "",
      billingRecordId: row.BillingRecordId,
      billingNumber: row.BillingNumber || null,
      invoiceDate: row.InvoiceDate,
      dueDate: row.DueDate,
      currencyCode: row.CurrencyCode,
      totalAmount: Number(row.TotalAmount || 0),
      paidAmount: Number(row.PaidAmount || 0),
      balanceAmount: Math.max(0, Number(row.TotalAmount || 0) - Number(row.PaidAmount || 0)),
      status: row.Status,
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRow?.total || 0) });
  } catch (error) { next(error); }
}

async function listApplications(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 20, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const businessCategory = String(req.query.businessCategory || "").trim();
    const registeredFromValue = String(req.query.registeredFrom || "").trim();
    const registeredToValue = String(req.query.registeredTo || "").trim();
    const normalizeDate = (value) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
    };
    const registeredFrom = registeredFromValue ? normalizeDate(registeredFromValue) : "";
    const registeredTo = registeredToValue ? normalizeDate(registeredToValue) : "";
    if (registeredFromValue && !registeredFrom) {
      return res.status(400).json({ error: "registeredFrom must be a valid date." });
    }
    if (registeredToValue && !registeredTo) {
      return res.status(400).json({ error: "registeredTo must be a valid date." });
    }
    const statuses = String(req.query.status || "")
      .split(",")
      .map((status) => status.trim())
      .filter((status) => status && status !== "All statuses");
    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(c.ClientCode LIKE ? OR c.CompanyName LIKE ? OR c.ContactPersonName LIKE ? OR c.MobileNumber LIKE ? OR c.Email LIKE ? OR c.GstNumber LIKE ? OR c.BusinessCategory LIKE ?)");
      params.push(...Array(7).fill(`%${search}%`));
    }
    if (businessCategory) {
      conditions.push("c.BusinessCategory LIKE ?");
      params.push(`%${businessCategory}%`);
    }
    if (statuses.length === 1) {
      conditions.push("c.RegistrationStatus = ?");
      params.push(statuses[0]);
    } else if (statuses.length > 1) {
      conditions.push(`c.RegistrationStatus IN (${statuses.map(() => "?").join(",")})`);
      params.push(...statuses);
    }
    if (registeredFrom) {
      conditions.push("DATE(c.CreatedAt) >= ?");
      params.push(registeredFrom);
    }
    if (registeredTo) {
      conditions.push("DATE(c.CreatedAt) <= ?");
      params.push(registeredTo);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const sortColumns = {
      clientCode: "c.ClientCode",
      companyName: "c.CompanyName",
      contactPersonName: "c.ContactPersonName",
      mobileNumber: "c.MobileNumber",
      email: "c.Email",
      businessCategory: "c.BusinessCategory",
      registeredAt: "c.CreatedAt",
      registrationStatus: "c.RegistrationStatus",
      status: "c.RegistrationStatus",
    };
    const requestedSort = String(req.query.sortBy || "registeredAt");
    const sortColumn = Object.prototype.hasOwnProperty.call(sortColumns, requestedSort)
      ? sortColumns[requestedSort]
      : "c.CreatedAt";
    const sortDescending = req.query.sortDescending === undefined
      || ["true", "1"].includes(String(req.query.sortDescending).toLowerCase());
    const sortDirection = sortDescending ? "DESC" : "ASC";
    const [[countRow]] = await pool.execute(`SELECT COUNT(*) AS total FROM \`Clients\` AS c ${where}`, params);
    const [rows] = await pool.execute(
      `SELECT c.* FROM \`Clients\` AS c ${where} ORDER BY ${sortColumn} ${sortDirection}, c.Id ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      id: row.Id,
      clientId: row.Id,
      clientCode: row.ClientCode,
      companyName: row.CompanyName,
      contactPersonName: row.ContactPersonName,
      mobileNumber: row.MobileNumber,
      email: row.Email,
      companyAddress: row.CompanyAddress,
      gstNumber: row.GstNumber,
      businessCategory: row.BusinessCategory,
      registrationStatus: row.RegistrationStatus,
      registeredAt: row.CreatedAt,
      assignedReviewerUserId: row.AssignedReviewerUserId,
      reviewedByUserId: row.ReviewedByUserId,
      reviewedAt: row.ReviewedAt,
      reviewNotes: row.ReviewNotes,
      createdAt: row.CreatedAt,
      updatedAt: row.UpdatedAt,
      documents: [],
      reviewerName: null,
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRow?.total || 0) });
  } catch (error) { next(error); }
}

async function listApprovers(req, res, next) {
  try {
    const [approverRows] = await pool.execute("SELECT * FROM `Approvers`");
    const [employeeRows] = await pool.execute(
      "SELECT e.*, d.Name AS DepartmentName FROM `Employees` e LEFT JOIN `Departments` d ON d.Id = e.DepartmentId",
    );
    const employeesById = new Map(employeeRows.map((row) => [row.Id, row]));
    const approvers = approverRows.map((row) => {
      const employeeId = row.EmployeeId || row.ApproverId || row.Id;
      const employee = employeesById.get(employeeId);
      return {
        approverId: row.ApproverId || row.Id,
        employeeCode: employee?.EmployeeCode || "",
        approverName: employee?.FullName || "",
        departmentId: employee?.DepartmentId || null,
        departmentName: employee?.DepartmentName || null,
        reviewerAccess: Boolean(row.ReviewerRoleManaged),
        linkedUserId: employee?.UserId || null,
        isActive: employee?.EmploymentStatus ? employee.EmploymentStatus !== "Inactive" : true,
      };
    });
    const employees = employeeRows.map((row) => ({
      employeeId: row.Id,
      employeeCode: row.EmployeeCode,
      employeeName: row.FullName,
      departmentId: row.DepartmentId || null,
      departmentName: row.DepartmentName || null,
      hasLinkedAccount: Boolean(row.UserId),
      hasActiveAccount: Boolean(row.UserId) && row.EmploymentStatus !== "Inactive",
    }));
    res.json({ approvers, employees });
  } catch (error) { next(error); }
}

async function listApproverEmployees(req, res, next) {
  try {
    const [rows] = await pool.execute(
      "SELECT e.Id AS employeeId, e.EmployeeCode AS employeeCode, e.FullName AS employeeName, e.DepartmentId AS departmentId, d.Name AS departmentName, e.UserId AS userId, e.EmploymentStatus AS employmentStatus FROM `Employees` e LEFT JOIN `Departments` d ON d.Id = e.DepartmentId WHERE e.EmploymentStatus = 'Active' AND e.IsDeleted = 0 ORDER BY e.FullName",
    );
    res.json({
      employees: rows.map((row) => ({
        employeeId: row.employeeId,
        employeeCode: row.employeeCode,
        employeeName: row.employeeName,
        departmentId: row.departmentId,
        departmentName: row.departmentName,
        hasLinkedAccount: Boolean(row.userId),
        hasActiveAccount: Boolean(row.userId) && row.employmentStatus === "Active",
      })),
    });
  } catch (error) { next(error); }
}

async function createApprover(req, res, next) {
  try {
    const employeeId = typeof req.body?.employeeId === "string"
      ? req.body.employeeId.trim()
      : "";
    if (!employeeId) return res.status(400).json({ error: "Choose an active employee." });

    const [employees] = await pool.execute(
      "SELECT e.Id, e.EmployeeCode, e.FullName, e.DepartmentId, d.Name AS DepartmentName FROM `Employees` e LEFT JOIN `Departments` d ON d.Id = e.DepartmentId WHERE e.Id = ? AND e.EmploymentStatus = 'Active' AND e.IsDeleted = 0 LIMIT 1",
      [employeeId],
    );
    if (!employees.length) return res.status(400).json({ error: "Choose an active employee." });

    const [existing] = await pool.execute(
      "SELECT ApproverId FROM `Approvers` WHERE ApproverId = ? LIMIT 1",
      [employeeId],
    );
    if (existing.length) return res.status(409).json({ error: "That employee is already configured as an approver." });

    const [result] = await pool.execute(
      "INSERT INTO `Approvers` (`ApproverId`, `ReviewerRoleManaged`) SELECT e.Id, ? FROM `Employees` e WHERE e.Id = ? AND e.EmploymentStatus = 'Active' AND e.IsDeleted = 0",
      [0, employeeId],
    );
    if (!result.affectedRows) return res.status(400).json({ error: "Choose an active employee." });
    res.status(201).json({
      approverId: employeeId,
      employeeCode: employees[0].EmployeeCode,
      approverName: employees[0].FullName || "",
      departmentId: employees[0].DepartmentId || null,
      departmentName: employees[0].DepartmentName || null,
      reviewerAccess: false,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That employee is already configured as an approver." });
    }
    next(error);
  }
}

async function updateApprover(req, res, next) {
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    const employeeId = typeof req.body?.employeeId === "string"
      ? req.body.employeeId.trim()
      : "";
    if (!employeeId) return res.status(400).json({ error: "Choose an active employee." });

    const currentApproverId = req.params.approverId;
    const [current] = await connection.execute(
      "SELECT ApproverId, ReviewerRoleManaged FROM `Approvers` WHERE ApproverId = ? LIMIT 1",
      [currentApproverId],
    );
    if (!current.length) return res.status(404).json({ error: "Not found" });

    const [employees] = await connection.execute(
      "SELECT e.Id, e.EmployeeCode, e.FullName, e.DepartmentId, d.Name AS DepartmentName FROM `Employees` e LEFT JOIN `Departments` d ON d.Id = e.DepartmentId WHERE e.Id = ? AND e.EmploymentStatus = 'Active' AND e.IsDeleted = 0 LIMIT 1",
      [employeeId],
    );
    if (!employees.length) return res.status(400).json({ error: "Choose an active employee." });

    const targetEmployeeId = employees[0].Id;
    if (targetEmployeeId !== currentApproverId) {
      const [existing] = await connection.execute(
        "SELECT ApproverId FROM `Approvers` WHERE ApproverId = ? LIMIT 1",
        [targetEmployeeId],
      );
      if (existing.length) return res.status(409).json({ error: "That employee is already configured as an approver." });

      await connection.beginTransaction();
      transactionOpen = true;
      await connection.execute("DELETE FROM `Approvers` WHERE ApproverId = ?", [currentApproverId]);
      const [result] = await connection.execute(
        "INSERT INTO `Approvers` (`ApproverId`, `ReviewerRoleManaged`) SELECT e.Id, ? FROM `Employees` e WHERE e.Id = ? AND e.EmploymentStatus = 'Active' AND e.IsDeleted = 0",
        [current[0].ReviewerRoleManaged ? 1 : 0, targetEmployeeId],
      );
      if (!result.affectedRows) {
        await connection.rollback();
        transactionOpen = false;
        return res.status(400).json({ error: "Choose an active employee." });
      }
      await connection.commit();
      transactionOpen = false;
    }

    res.json({
      approverId: targetEmployeeId,
      employeeCode: employees[0].EmployeeCode,
      approverName: employees[0].FullName || "",
      departmentId: employees[0].DepartmentId || null,
      departmentName: employees[0].DepartmentName || null,
      reviewerAccess: Boolean(current[0].ReviewerRoleManaged),
    });
  } catch (error) {
    if (transactionOpen) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Approver update");
      if (rollbackError) return next(rollbackError);
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That employee is already configured as an approver." });
    }
    next(error);
  } finally {
    connection.release();
  }
}

async function linkApproverAccount(req, res, next) {
  try {
    const approverId = req.params.approverId;
    const [employees] = await pool.execute(
      "SELECT Id, Email, UserId, EmploymentStatus FROM `Employees` WHERE Id = ? LIMIT 1",
      [approverId],
    );
    if (!employees.length) return res.status(404).json({ error: "Approver not found" });

    let userId = employees[0].UserId;
    if (!userId && employees[0].Email) {
      const [users] = await pool.execute(
        "SELECT Id, IsActive FROM `AspNetUsers` WHERE LOWER(NormalizedEmail) = LOWER(?) LIMIT 2",
        [String(employees[0].Email).trim()],
      );
      if (users.length === 1) {
        userId = users[0].Id;
        await pool.execute("UPDATE `Employees` SET UserId = ? WHERE Id = ?", [userId, approverId]);
      }
    }
    if (!userId) return res.status(404).json({ error: "No matching employee login was found" });

    const [users] = await pool.execute(
      "SELECT IsActive FROM `AspNetUsers` WHERE Id = ? LIMIT 1",
      [userId],
    );
    const hasLinkedAccount = true;
    const hasActiveAccount = Boolean(users[0]?.IsActive) &&
      String(employees[0].EmploymentStatus).toLowerCase() !== "inactive";
    res.json({ hasLinkedAccount, hasActiveAccount });
  } catch (error) { next(error); }
}

async function createBilling(req, res, next) {
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    const body = req.body || {};
    const clientId = String(body.clientId || "");
    const periodStart = String(body.periodStart || "");
    const periodEnd = String(body.periodEnd || "");
    const billingDate = String(body.billingDate || "");
    if (!clientId || !periodStart || !periodEnd || !billingDate) {
      return res.status(400).json({ error: "Client, billing period, and billing date are required." });
    }
    if (periodEnd < periodStart) {
      return res.status(400).json({ error: "Billing period end must not be before its start." });
    }

    await connection.beginTransaction();
    transactionOpen = true;
    const [clientRows] = await connection.execute(
      "SELECT Id, CompanyAddress, CompanyName FROM `Clients` WHERE Id = ? LIMIT 1",
      [clientId],
    );
    if (!clientRows.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(400).json({ error: "The selected client could not be found." });
    }
    const client = clientRows[0];
    let project = null;
    if (body.projectId) {
      const [projectRows] = await connection.execute(
        "SELECT Id, ProjectName FROM Projects WHERE Id = ? AND ClientId = ? LIMIT 1",
        [String(body.projectId), clientId],
      );
      if (!projectRows.length) {
        await connection.rollback();
        transactionOpen = false;
        return res.status(400).json({ error: "The selected project does not belong to this client." });
      }
      project = projectRows[0];
    }
    let taxRule = null;
    if (body.taxRuleId) {
      const [taxRows] = await connection.execute(
        "SELECT * FROM `BillingTaxRules` WHERE Id = ? AND IsActive = 1 LIMIT 1",
        [body.taxRuleId],
      );
      taxRule = taxRows[0] || null;
    }

    const lines = Array.isArray(body.lines) ? body.lines : [];
    const subtotal = lines.reduce((sum, line) => {
      const quantity = Number(line.quantity || 0);
      const rate = Number(line.unitRate || 0);
      return sum + quantity * rate;
    }, 0);
    const discountValue = Number(body.discountValue || 0);
    const discountAmount = body.discountType === "Percentage"
      ? subtotal * Math.min(100, Math.max(0, discountValue)) / 100
      : Math.min(subtotal, Math.max(0, discountValue));
    const taxable = subtotal - discountAmount;
    const taxRate = taxRule
      ? Number(taxRule.IntegratedTaxPercentage || 0)
        || Number(taxRule.CentralTaxPercentage || 0) + Number(taxRule.StateTaxPercentage || 0)
      : 0;
    const taxAmount = taxable * taxRate / 100;
    const grandTotal = taxable + taxAmount;
    const [countRows] = await connection.execute(
      "SELECT COUNT(*) AS total FROM `BillingRecords`",
    );
    const billingNumber = `BILL-${new Date().getUTCFullYear()}-${String(Number(countRows[0]?.total || 0) + 1).padStart(5, "0")}`;
    const billingId = crypto.randomUUID();
    await connection.execute(
      `INSERT INTO \`BillingRecords\`
       (Id, BillingNumber, ClientId, ClientLocation, PlaceOfSupply, PeriodStart, PeriodEnd,
        BillingDate, CurrencyCode, ServiceDetails, ServiceDescription, DiscountType,
        DiscountValue, Subtotal, DiscountAmount, TaxAmount, GrandTotal, TaxRuleId,
        TaxRuleNameSnapshot, TaxRuleCodeSnapshot, CentralTaxPercentage, StateTaxPercentage,
        IntegratedTaxPercentage, Status, CreatedByUserId, CreatedAt, Version, IsActive)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        billingId,
        billingNumber,
        clientId,
        client.CompanyAddress || "",
        String(body.placeOfSupply || client.CompanyAddress || ""),
        periodStart,
        periodEnd,
        billingDate,
        String(body.currencyCode || "INR"),
        String(project?.ProjectName || body.serviceDetails || "Billing services").slice(0, 2000),
        String(body.serviceDescription || "").slice(0, 2000),
        body.discountType === "Percentage" ? "Percentage" : "Fixed",
        discountValue,
        subtotal,
        discountAmount,
        taxAmount,
        grandTotal,
        body.taxRuleId || null,
        taxRule?.Name || null,
        taxRule?.Code || null,
        taxRule ? Number(taxRule.CentralTaxPercentage || 0) : 0,
        taxRule ? Number(taxRule.StateTaxPercentage || 0) : 0,
        taxRule ? Number(taxRule.IntegratedTaxPercentage || 0) : 0,
        "Draft",
        req.user.sub,
        new Date(),
        Buffer.alloc(8),
        1,
      ],
    );

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const quantity = Number(line.quantity || 0);
      const unitRate = Number(line.unitRate || 0);
      const lineAmount = quantity * unitRate;
      if (quantity <= 0 || unitRate < 0) continue;
      await connection.execute(
        `INSERT INTO \`BillingDetails\`
         (Id, BillingRecordId, LineType, JobRole, EmployeeCount, WorkingDays, Description,
          Quantity, Unit, UnitRate, DiscountAmount, LineAmount, TaxRate, SortOrder, IsActive, IsDeleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, 0)`,
        [
          crypto.randomUUID(),
          billingId,
          line.lineType === "Manpower" ? "Manpower" : "Additional",
          line.jobRole || null,
          line.employeeCount ? Number(line.employeeCount) : null,
          line.workingDays ? Number(line.workingDays) : null,
          String(line.description || "").slice(0, 500),
          quantity,
          String(line.unit || "Unit").slice(0, 32),
          unitRate,
          lineAmount,
          taxRate,
          index,
        ],
      );
    }
    await connection.commit();
    transactionOpen = false;
    res.status(201).json({
      id: billingId,
      billingNumber,
      clientId,
      clientName: client.CompanyName || "",
      periodStart,
      periodEnd,
      billingDate,
      currencyCode: String(body.currencyCode || "INR"),
      subtotal,
      discountAmount,
      taxAmount,
      grandTotal,
      status: "Draft",
    });
  } catch (error) {
    if (transactionOpen) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Billing record creation");
      if (rollbackError) return next(rollbackError);
    }
    next(error);
  } finally {
    connection.release();
  }
}

async function listBillings(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const offset = (page - 1) * pageSize;
    const [countRows] = await pool.execute("SELECT COUNT(*) AS total FROM `BillingRecords`");
    const [rows] = await pool.execute(
      "SELECT * FROM `BillingRecords` ORDER BY CreatedAt DESC LIMIT ? OFFSET ?",
      [pageSize, offset],
    );
    const items = rows.map((row) => ({
      id: row.Id,
      billingNumber: row.BillingNumber,
      clientId: row.ClientId,
      clientName: "",
      periodStart: row.PeriodStart,
      periodEnd: row.PeriodEnd,
      billingDate: row.BillingDate,
      currencyCode: row.CurrencyCode,
      status: row.Status,
      subtotal: Number(row.Subtotal || 0),
      discountAmount: Number(row.DiscountAmount || 0),
      taxAmount: Number(row.TaxAmount || 0),
      grandTotal: Number(row.GrandTotal || 0),
      lines: [],
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRows[0]?.total || 0) });
  } catch (error) { next(error); }
}

async function listReviewerDirectory(req, res, next) {
  try {
    const [approverRows] = await pool.execute("SELECT * FROM `Approvers`");
    const [employeeRows] = await pool.execute("SELECT * FROM `Employees`");
    const employeesById = new Map(employeeRows.map((row) => [row.Id, row]));
    res.json(approverRows.map((row) => {
      const employeeId = row.EmployeeId || row.ApproverId || row.Id;
      const employee = employeesById.get(employeeId);
      return {
        approverId: row.ApproverId || row.Id,
        approverName: employee?.FullName || "",
        displayName: employee?.FullName || "",
        email: employee?.Email || null,
        departmentName: null,
        canBeAssigned: true,
      };
    }));
  } catch (error) { next(error); }
}

async function manpowerOverview(req, res, next) {
  try {
    const weekStart = String(req.query.weekStart || "").slice(0, 10);
    const [requirements] = await pool.execute(
      `SELECT mr.*, c.CompanyName AS ClientName,
              (SELECT COUNT(*) FROM \`EmployeeAssignments\` ea
               WHERE ea.ManpowerRequirementId = mr.Id AND ea.Status IN ('Assigned', 'Active')) AS AllocatedCount,
              (SELECT COUNT(*) FROM \`EmployeeAssignments\` ea
               WHERE ea.ManpowerRequirementId = mr.Id AND ea.Status = 'Active') AS JoinedCount,
              (SELECT COUNT(*) FROM \`EmployeeAssignments\` ea
               WHERE ea.ManpowerRequirementId = mr.Id) AS AssignmentCount
       FROM \`ManpowerRequirements\` mr
       LEFT JOIN \`Clients\` c ON c.Id = mr.ClientId
       ORDER BY mr.SubmittedAt DESC`,
    );
    const normalizedRequirements = requirements.map((row) => ({
      id: row.Id,
      clientId: row.ClientId,
      clientName: row.ClientName || "",
      jobRole: row.JobRole,
      description: row.Description,
      requiredCount: Number(row.RequiredCount || 0),
      requiredExperienceYears: row.RequiredExperienceYears == null ? undefined : Number(row.RequiredExperienceYears),
      workLocation: row.WorkLocation || "",
      joiningDate: row.JoiningDate,
      shiftDetails: row.ShiftDetails,
      status: row.Status || "New",
      submittedAt: row.SubmittedAt,
      allocatedCount: Number(row.AllocatedCount || 0),
      joinedCount: Number(row.JoinedCount || 0),
      assignmentCount: Number(row.AssignmentCount || 0),
    }));
    res.json({
      weekStart,
      weekEnd: weekStart ? weekStart : "",
      requirements: normalizedRequirements,
      assignments: [],
    });
  } catch (error) { next(error); }
}

function isValidManpowerDate(value) {
  if (!value) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

async function updateManpowerRequirement(req, res, next) {
  const body = req.body || {};
  const clientId = String(body.clientId || "").trim();
  const jobRole = String(body.jobRole || "").trim();
  const description = String(body.description || "").trim() || null;
  const requiredCount = Number(body.requiredCount);
  const requiredExperienceYears = body.requiredExperienceYears == null || body.requiredExperienceYears === ""
    ? null
    : Number(body.requiredExperienceYears);
  const workLocation = String(body.workLocation || "").trim();
  const joiningDate = String(body.joiningDate || "").trim() || null;
  const shiftDetails = String(body.shiftDetails || "").trim() || null;

  if (!clientId || !jobRole || !workLocation || !Number.isSafeInteger(requiredCount) || requiredCount < 1) {
    return res.status(400).json({ error: "Client, job role, work location, and a positive whole employee count are required." });
  }
  if (jobRole.length > 160 || workLocation.length > 200 || (description && description.length > 2000)
    || (shiftDetails && shiftDetails.length > 200)) {
    return res.status(400).json({ error: "Requirement details exceed the allowed field lengths." });
  }
  if (requiredExperienceYears !== null && (!Number.isFinite(requiredExperienceYears)
    || requiredExperienceYears < 0 || requiredExperienceYears > 999.99
    || Number(requiredExperienceYears.toFixed(2)) !== requiredExperienceYears)) {
    return res.status(400).json({ error: "Required experience must be between 0 and 999.99 years." });
  }
  if (!isValidManpowerDate(joiningDate)) {
    return res.status(400).json({ error: "Joining date must use YYYY-MM-DD." });
  }

  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [requirements] = await connection.execute(
      "SELECT Id, ClientId FROM `ManpowerRequirements` WHERE Id = ? FOR UPDATE",
      [req.params.requirementId],
    );
    if (!requirements.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(404).json({ error: "Manpower requirement not found." });
    }

    const [clients] = await connection.execute("SELECT Id FROM `Clients` WHERE Id = ? LIMIT 1", [clientId]);
    if (!clients.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(400).json({ error: "The selected client could not be found." });
    }
    const [[allocationCount]] = await connection.execute(
      `SELECT COUNT(*) AS assignmentCount,
              COALESCE(SUM(Status IN ('Assigned', 'Active')), 0) AS allocatedCount
       FROM \`EmployeeAssignments\` WHERE ManpowerRequirementId = ?`,
      [req.params.requirementId],
    );
    const allocatedCount = Number(allocationCount?.allocatedCount || 0);
    if (requiredCount < allocatedCount) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(409).json({ error: "Required count cannot be less than the employees already allocated." });
    }
    if (Number(allocationCount?.assignmentCount || 0) > 0
      && String(requirements[0].ClientId).toLowerCase() !== clientId.toLowerCase()) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(409).json({ error: "The client cannot be changed while assignments are linked to the requirement." });
    }

    await connection.execute(
      `UPDATE \`ManpowerRequirements\`
       SET ClientId = ?, JobRole = ?, Description = ?, RequiredCount = ?,
           RequiredExperienceYears = ?, WorkLocation = ?, JoiningDate = ?, ShiftDetails = ?
       WHERE Id = ?`,
      [
        clientId, jobRole, description, requiredCount, requiredExperienceYears,
        workLocation, joiningDate, shiftDetails, req.params.requirementId,
      ],
    );
    await connection.commit();
    transactionOpen = false;
    res.json({ id: req.params.requirementId });
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ error: "The selected client could not be found." });
    }
    next(error);
  } finally {
    connection?.release();
  }
}

async function removeManpowerRequirement(req, res, next) {
  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [requirements] = await connection.execute(
      "SELECT Id FROM `ManpowerRequirements` WHERE Id = ? FOR UPDATE",
      [req.params.requirementId],
    );
    if (!requirements.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(404).json({ error: "Manpower requirement not found." });
    }

    if (await hasReferencingRecords(connection, "ManpowerRequirements", "Id", req.params.requirementId)) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(409).json({
        error: "This requirement has assignments or linked records and cannot be deleted.",
      });
    }

    await connection.execute(
      "DELETE FROM `ManpowerRequirements` WHERE Id = ?",
      [req.params.requirementId],
    );
    await connection.commit();
    transactionOpen = false;
    res.status(204).send();
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({ error: "This requirement has linked records and cannot be deleted." });
    }
    next(error);
  } finally {
    connection?.release();
  }
}

async function manpowerAvailability(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 50, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const conditions = [];
    const params = [];
    if (search) {
      conditions.push("(FullName LIKE ? OR EmployeeCode LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [[countRow]] = await pool.execute(`SELECT COUNT(*) AS total FROM \`Employees\` ${where}`, params);
    const [rows] = await pool.execute(
      `SELECT * FROM \`Employees\` ${where} ORDER BY FullName LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const items = rows.map((row) => ({
      employeeId: row.Id,
      employeeCode: row.EmployeeCode,
      employeeName: row.FullName,
      designation: null,
      department: null,
      skills: row.Skills,
      availabilityStatus: row.EmploymentStatus === "Active" ? "Available" : "Unavailable",
      assignments: [],
    }));
    res.json({ items, page, pageSize, totalCount: Number(countRow?.total || 0) });
  } catch (error) { next(error); }
}

function activate(table, column) {
  return async (req, res, next) => {
    try {
      const [result] = await pool.execute(`UPDATE ${tableName(table)} SET IsActive = 1 WHERE \`${column}\` = ?`, [req.params[Object.keys(req.params)[0]]]);
      if (!result.affectedRows) return res.status(404).json({ error: "Not found" });
      res.status(204).send();
    } catch (error) { next(error); }
  };
}

function deactivate(table, column) {
  return async (req, res, next) => {
    try {
      const [result] = await pool.execute(`UPDATE ${tableName(table)} SET IsActive = 0 WHERE \`${column}\` = ?`, [req.params[Object.keys(req.params)[0]]]);
      if (!result.affectedRows) return res.status(404).json({ error: "Not found" });
      res.status(204).send();
    } catch (error) { next(error); }
  };
}

function notImplemented(name) {
  return (req, res) => res.status(503).json({ error: `${name} is unavailable in the Node.js port` });
}

async function permissionMatrix(req, res, next) {
  try {
    const [definitions] = await pool.execute(
      "SELECT Id AS id, `Key` AS permission, Description AS description FROM `Permissions` ORDER BY `Key`",
    );
    const [rows] = await pool.execute(
      `SELECT r.Name AS role, p.\`Key\` AS permission, rp.\`Grant\` AS grantValue
       FROM \`AspNetRoles\` AS r
       INNER JOIN \`RolePermissions\` AS rp ON rp.RoleId = r.Id
       INNER JOIN \`Permissions\` AS p ON p.Id = rp.PermissionId
       ORDER BY p.\`Key\`, r.Name`,
    );
    const grantsByPermission = new Map();
    for (const row of rows) {
      if (!row.grantValue || row.grantValue === "No" || row.grantValue === "Yes") continue;
      const grants = grantsByPermission.get(row.permission) || new Set();
      grants.add(row.grantValue);
      grantsByPermission.set(row.permission, grants);
    }
    res.json({
      definitions: definitions.map((definition) => ({
        key: definition.permission,
        description: definition.description,
        allowedGrants: [
          "No",
          "Yes",
          ...[...(grantsByPermission.get(definition.permission) || [])].sort(),
        ],
      })),
      grants: rows.map((row) => ({
        role: row.role,
        permission: row.permission,
        grant: row.grantValue,
      })),
    });
  } catch (error) { next(error); }
}

async function updatePermission(req, res, next) {
  try {
    await pool.execute("UPDATE RolePermissions rp JOIN AspNetRoles r ON r.Id = rp.RoleId JOIN Permissions p ON p.Id = rp.PermissionId SET rp.`Grant` = ? WHERE r.Name = ? AND p.`Key` = ?", [req.body.grant, req.params.roleName, req.params.permission]);
    res.status(204).send();
  } catch (error) { next(error); }
}

async function currentPermissions(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT p.`Key`, rp.`Grant` FROM AspNetUserRoles ur JOIN RolePermissions rp ON rp.RoleId = ur.RoleId JOIN Permissions p ON p.Id = rp.PermissionId WHERE ur.UserId = ?", [req.user.sub]);
    res.json({
      permissions: [...new Set(rows
        .filter(row => row.Grant !== "No")
        .map(row => row.Key))],
    });
  } catch (error) { next(error); }
}

module.exports = { list, listJobPosts, listAdminUsers, getAdminUser, listAdminRoles, createAdminRole, listSafetySlips, listPerformanceSheets, createPerformanceSheet, listReferrals, listBy, getById, getClientApplication, getByKey, insert, createJobPost, updateJobPost, removeJobPost, insertFor, update, remove, activate, deactivate, notImplemented, permissionMatrix, updatePermission, currentPermissions, listClientEnquiries, listClientEnquiryLocations, listEmployeeApplications, createInvoice, listInvoices, listApplications, listApprovers, listApproverEmployees, createApprover, updateApprover, linkApproverAccount, createBilling, listBillings, listReviewerDirectory, manpowerOverview, manpowerAvailability, updateManpowerRequirement, removeManpowerRequirement };
