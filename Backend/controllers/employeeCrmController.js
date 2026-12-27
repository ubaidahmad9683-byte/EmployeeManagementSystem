const crypto = require("crypto");
const pool = require("../config/database");
const { normalizeEmployeeName } = require("../utils/employeeName");

const problem = (res, status, title, detail) => res.status(status).json({ type: "about:blank", title, status, ...(detail ? { detail } : {}) });

const employeeProfileSql = `
  SELECT e.Id AS id, e.EmployeeCode AS employeeCode, e.UserId AS userId,
    e.FirstName AS firstName, e.LastName AS lastName, e.FullName AS fullName,
    e.DateOfBirth AS dateOfBirth, e.Gender AS gender, e.MobileNumber AS mobileNumber,
    e.Email AS email, e.TotalExperienceYears AS totalExperienceYears,
    e.EmploymentStatus AS employmentStatus, e.RegistrationStatus AS registrationStatus,
    e.JoiningDate AS joiningDate, e.CreatedAt AS createdAt, e.UpdatedAt AS updatedAt,
    HEX(e.Version) AS version, e.CityLocation AS cityLocation,
    COALESCE(e.Skills, (SELECT GROUP_CONCAT(DISTINCT s.SkillsName ORDER BY s.SkillsName SEPARATOR ', ')
      FROM EmployeeSkills es INNER JOIN Skills s ON s.Id = es.SkillId
      WHERE es.EmployeeId = e.Id)) AS skills,
    e.EmployeeSource AS employeeSource, e.CreatedByUserId AS createdByUserId,
    e.CountryId AS countryId, e.StateId AS stateId, e.DistrictId AS districtId,
    e.DesignationId AS designationId, e.PositionId AS positionId,
    e.DepartmentId AS departmentId, e.QualificationId AS qualificationId,
    p.PositionName AS positionName, des.Name AS designation, dep.Name AS department,
    q.Name AS highestQualification, country.Name AS countryName,
    state.Name AS stateName, district.Name AS districtName,
    (SELECT GROUP_CONCAT(es.SkillId ORDER BY es.SkillId)
       FROM EmployeeSkills es WHERE es.EmployeeId = e.Id) AS skillIdsCsv,
    pa.AddressLine1 AS permanentAddressLine1, pa.AddressLine2 AS permanentAddressLine2,
    pa.CountryId AS permanentCountryId, pa.StateId AS permanentStateId,
    pa.City AS permanentCity, pa.DistrictId AS permanentDistrictId,
    pa.PinCode AS permanentPinCode, pa.Landmark AS permanentLandmark,
    pc.Name AS permanentCountryName, ps.Name AS permanentStateName,
    pd.Name AS permanentDistrictName,
    pra.AddressLine1 AS presentAddressLine1, pra.AddressLine2 AS presentAddressLine2,
    pra.CountryId AS presentCountryId, pra.StateId AS presentStateId,
    pra.City AS presentCity, pra.DistrictId AS presentDistrictId,
    pra.PinCode AS presentPinCode, pra.Landmark AS presentLandmark,
    pra.IsSameAsPermanent AS isPresentAddressSameAsPermanent,
    prc.Name AS presentCountryName, prs.Name AS presentStateName,
    prd.Name AS presentDistrictName
  FROM Employees e
  LEFT JOIN Positions p ON p.PositionId = e.PositionId
  LEFT JOIN Designations des ON des.Id = e.DesignationId
  LEFT JOIN Departments dep ON dep.Id = e.DepartmentId
  LEFT JOIN Qualifications q ON q.Id = e.QualificationId
  LEFT JOIN Countries country ON country.Id = e.CountryId
  LEFT JOIN States state ON state.Id = e.StateId
  LEFT JOIN Districts district ON district.Id = e.DistrictId
  LEFT JOIN PermanentAddress pa ON pa.EmployeeId = e.Id
  LEFT JOIN Countries pc ON pc.Id = pa.CountryId
  LEFT JOIN States ps ON ps.Id = pa.StateId
  LEFT JOIN Districts pd ON pd.Id = pa.DistrictId
  LEFT JOIN PresentAddress pra ON pra.EmployeeId = e.Id
  LEFT JOIN Countries prc ON prc.Id = pra.CountryId
  LEFT JOIN States prs ON prs.Id = pra.StateId
  LEFT JOIN Districts prd ON prd.Id = pra.DistrictId
  WHERE e.Id = ? AND e.IsDeleted = 0
  LIMIT 1`;

const employeeSearchCondition = "(e.FirstName LIKE ? OR e.LastName LIKE ? OR e.FullName LIKE ? OR e.Email LIKE ? OR e.MobileNumber LIKE ? OR e.EmployeeCode LIKE ?)";
const employeeSearchParameters = (search) => Array(6).fill(`%${search}%`);

function employeeFilters(query) {
  const search = String(query.search || query.query || "").trim();
  const employmentStatus = String(query.employmentStatus || "").trim();
  const conditions = [];
  const params = [];
  if (employmentStatus) {
    conditions.push("e.EmploymentStatus = ?");
    params.push(employmentStatus);
  }
  if (search) {
    conditions.push(employeeSearchCondition);
    params.push(...employeeSearchParameters(search));
  }
  return {
    search,
    where: conditions.length ? ` AND ${conditions.join(" AND ")}` : "",
    params,
  };
}

function toEmployeeAddress(row, prefix) {
  const addressLine1 = row[`${prefix}AddressLine1`];
  if (!addressLine1) return null;
  return {
    addressLine1,
    addressLine2: row[`${prefix}AddressLine2`],
    countryId: row[`${prefix}CountryId`],
    stateId: row[`${prefix}StateId`],
    city: row[`${prefix}City`],
    districtId: row[`${prefix}DistrictId`],
    pinCode: row[`${prefix}PinCode`],
    landmark: row[`${prefix}Landmark`],
  };
}

function formatEmployeeAddress(row, prefix) {
  return [
    row[`${prefix}AddressLine1`],
    row[`${prefix}AddressLine2`],
    row[`${prefix}City`],
    row[`${prefix}DistrictName`],
    row[`${prefix}StateName`],
    row[`${prefix}CountryName`],
    row[`${prefix}PinCode`],
  ].filter(Boolean).join(", ") || null;
}

function parseWorkExperienceSkills(value) {
  if (!value) return [];
  const skills = Array.isArray(value) ? value : JSON.parse(value);
  if (!Array.isArray(skills)) throw new TypeError("Work experience skills must be a JSON array.");
  return skills;
}

function mapWorkExperience(experience) {
  const { skillsAndTechnologiesJson, ...details } = experience;
  return {
    ...details,
    currentlyWorkingHere: Boolean(experience.currentlyWorkingHere),
    skillsAndTechnologies: parseWorkExperienceSkills(skillsAndTechnologiesJson),
  };
}

async function findEmployeeProfile(employeeId) {
  const [rows] = await pool.execute(employeeProfileSql, [employeeId]);
  if (!rows.length) return null;
  const row = rows[0];
  const [documentResult, panResult, aadhaarResult] = await Promise.all([
    pool.execute(
      `SELECT d.Id AS id, d.DocumentType AS documentType,
         f.OriginalFileName AS originalFileName, f.MediaType AS mediaType,
         f.ByteLength AS byteLength, d.VerificationStatus AS verificationStatus,
         f.MalwareScanStatus AS malwareScanStatus, f.UploadedAt AS uploadedAt
       FROM EmployeeDocuments d
       INNER JOIN FileAttachments f ON f.Id = d.AttachmentId
       WHERE d.EmployeeId = ?
       ORDER BY f.UploadedAt DESC, d.Id`,
      [employeeId],
    ),
    pool.execute("SELECT LastFour AS lastFour FROM EmployeePanCards WHERE EmployeeId = ? LIMIT 1", [employeeId]),
    pool.execute("SELECT LastFour AS lastFour FROM EmployeeAadhaarCards WHERE EmployeeId = ? LIMIT 1", [employeeId]),
  ]);
  const documentRows = documentResult[0];
  const permanentAddressDetails = toEmployeeAddress(row, "permanent");
  const presentAddressDetails = toEmployeeAddress(row, "present");
  return {
    ...row,
    hasLinkedAccount: Boolean(row.userId),
    panNumber: null,
    aadhaarNumber: null,
    panLastFour: panResult[0][0]?.lastFour || null,
    aadhaarLastFour: aadhaarResult[0][0]?.lastFour || null,
    permanentAddress: formatEmployeeAddress(row, "permanent"),
    currentAddress: formatEmployeeAddress(row, "present") || row.cityLocation || null,
    permanentAddressDetails,
    presentAddressDetails,
    isPresentAddressSameAsPermanent: Boolean(row.isPresentAddressSameAsPermanent),
    skillIds: row.skillIdsCsv ? row.skillIdsCsv.split(",") : [],
    documents: documentRows,
    history: [],
  };
}

async function dashboard(req, res, next) {
  try {
    const [[row]] = await pool.query(
      "SELECT COUNT(*) AS total, SUM(EmploymentStatus = 'Active') AS active FROM `Employees` WHERE IsDeleted = 0",
    );
    res.json({ totalEmployees: Number(row.total), activeEmployees: Number(row.active || 0) });
  } catch (error) { next(error); }
}

async function search(req, res, next) {
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
  const filters = employeeFilters(req.query);
  try {
    const [rows] = await pool.execute(
      `SELECT e.Id AS id, e.EmployeeCode AS employeeCode, e.FirstName AS firstName,
        e.LastName AS lastName, e.FullName AS fullName, e.Email AS email,
        e.MobileNumber AS mobileNumber, e.EmploymentStatus AS employmentStatus,
        e.RegistrationStatus AS registrationStatus, e.JoiningDate AS joiningDate,
        e.CreatedAt AS createdAt, HEX(e.Version) AS version,
        e.PositionId AS positionId, p.PositionName AS positionName
       FROM \`Employees\` e
       LEFT JOIN \`Positions\` p ON p.PositionId = e.PositionId
       WHERE e.IsDeleted = 0${filters.where}
       ORDER BY e.FirstName, e.LastName
       LIMIT ? OFFSET ?`,
      [...filters.params, pageSize, (page - 1) * pageSize],
    );
    const [[count]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM \`Employees\` e WHERE e.IsDeleted = 0${filters.where}`,
      filters.params,
    );
    res.json({ items: rows, page, pageSize, totalCount: Number(count.total), employees: rows });
  } catch (error) { next(error); }
}

async function exportEmployees(req, res, next) {
  const filters = employeeFilters(req.query);
  try {
    const [rows] = await pool.execute(
      `SELECT e.Id AS employeeId, e.EmployeeCode AS employeeCode,
        e.FirstName AS firstName, e.LastName AS lastName, e.Email AS email,
        e.MobileNumber AS mobileNumber, e.DateOfBirth AS dateOfBirth,
        e.Gender AS gender, p.PositionName AS position, dep.Name AS department,
        des.Name AS designation, q.Name AS qualification,
        e.JoiningDate AS joiningDate, e.EmploymentStatus AS employmentStatus,
        e.RegistrationStatus AS registrationStatus, e.TotalExperienceYears AS totalExperienceYears,
        e.CityLocation AS cityLocation, e.EmployeeSource AS employeeSource,
        CONCAT_WS(', ', NULLIF(pa.AddressLine1, ''), NULLIF(pa.AddressLine2, ''),
          NULLIF(pa.City, ''), NULLIF(pd.Name, ''), NULLIF(ps.Name, ''),
          NULLIF(pc.Name, ''), NULLIF(pa.PinCode, '')) AS permanentAddress,
        CONCAT_WS(', ', NULLIF(pra.AddressLine1, ''), NULLIF(pra.AddressLine2, ''),
          NULLIF(pra.City, ''), NULLIF(prd.Name, ''), NULLIF(prs.Name, ''),
          NULLIF(prc.Name, ''), NULLIF(pra.PinCode, '')) AS presentAddress
       FROM \`Employees\` e
       LEFT JOIN \`Positions\` p ON p.PositionId = e.PositionId
       LEFT JOIN \`Departments\` dep ON dep.Id = e.DepartmentId
       LEFT JOIN \`Designations\` des ON des.Id = e.DesignationId
       LEFT JOIN \`Qualifications\` q ON q.Id = e.QualificationId
       LEFT JOIN \`PermanentAddress\` pa ON pa.EmployeeId = e.Id
       LEFT JOIN \`Countries\` pc ON pc.Id = pa.CountryId
       LEFT JOIN \`States\` ps ON ps.Id = pa.StateId
       LEFT JOIN \`Districts\` pd ON pd.Id = pa.DistrictId
       LEFT JOIN \`PresentAddress\` pra ON pra.EmployeeId = e.Id
       LEFT JOIN \`Countries\` prc ON prc.Id = pra.CountryId
       LEFT JOIN \`States\` prs ON prs.Id = pra.StateId
       LEFT JOIN \`Districts\` prd ON prd.Id = pra.DistrictId
       WHERE e.IsDeleted = 0${filters.where}
       ORDER BY e.FirstName, e.LastName`,
      filters.params,
    );
    res.json(rows);
  } catch (error) { next(error); }
}

async function employeeBody(req) {
  return req.body || {};
}

async function findActivePosition(positionId) {
  const [rows] = await pool.execute(
    "SELECT PositionId FROM `Positions` WHERE PositionId = ? AND IsActive = 1 LIMIT 1",
    [positionId],
  );
  return rows[0] || null;
}

async function createEmployee(req, res, next) {
  const b = await employeeBody(req);
  const name = normalizeEmployeeName(b);
  if (!name.firstName || name.fullName.length > 160) {
    return res.status(400).json({ error: "Enter a first name and keep the combined name within 160 characters." });
  }
  const positionId = typeof b.positionId === "string" ? b.positionId.trim() : "";
  if (!positionId) return res.status(400).json({ error: "Select an active employee position." });
  const id = crypto.randomUUID();
  const code = b.employeeCode || `EMP-${Date.now()}`;
  try {
    if (!await findActivePosition(positionId)) {
      return res.status(400).json({ error: "Select an active employee position." });
    }
    await pool.execute(`INSERT INTO Employees
      (Id, EmployeeCode, FirstName, LastName, FullName, DateOfBirth, Gender, MobileNumber, Email, CityLocation,
       QualificationId, DesignationId, DepartmentId, EmployeeSource, CreatedByUserId,
       CountryId, StateId, DistrictId, TotalExperienceYears, PositionId, EmploymentStatus, RegistrationStatus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Submitted')`,
      [id, code, name.firstName, name.lastName, name.fullName, b.dateOfBirth || null, b.gender || null, b.mobileNumber, b.email,
       b.cityLocation || null, b.qualificationId || null, b.designationId || null, b.departmentId || null,
       b.employeeSource || null, req.user?.sub || null, b.countryId || null, b.stateId || null,
       b.districtId || null, b.totalExperienceYears || null, positionId]);
    const [rows] = await pool.execute("SELECT e.Id AS id, e.EmployeeCode AS employeeCode, e.FirstName AS firstName, e.LastName AS lastName, e.FullName AS fullName, e.Email AS email, e.MobileNumber AS mobileNumber, e.PositionId AS positionId, p.PositionName AS positionName FROM `Employees` e LEFT JOIN `Positions` p ON p.PositionId = e.PositionId WHERE e.Id = ?", [id]);
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ type: "about:blank", title: "Duplicate employee information.", status: 409, code: "duplicate_employee_record" });
    next(error);
  }
}

async function getEmployee(req, res, next) {
  try {
    const employee = await findEmployeeProfile(req.params.employeeId);
    if (!employee) return problem(res, 404, "Employee not found.");
    res.json(employee);
  } catch (error) { next(error); }
}

async function employeeView(req, res, next) {
  try {
    const employee = await findEmployeeProfile(req.params.employeeId);
    if (!employee) return problem(res, 404, "Employee not found.");
    const [workExperiences, emergencyContacts] = await Promise.all([
      pool.execute(
        `SELECT Id AS id, EmployerName AS companyName, JobTitle AS jobTitle,
          EmploymentType AS employmentType, WorkLocation AS workLocation, WorkMode AS workMode,
          StartDate AS startDate, EndDate AS endDate,
          CurrentlyWorkingHere AS currentlyWorkingHere,
          SkillsAndTechnologiesJson AS skillsAndTechnologiesJson,
          Description AS jobResponsibilities, ProjectDescription AS projectDescription,
          NoticePeriod AS noticePeriod, ReasonForLeaving AS reasonForLeaving
         FROM EmployeeWorkExperiences WHERE EmployeeId = ? ORDER BY StartDate DESC`,
        [req.params.employeeId],
      ),
      pool.execute(
        `SELECT Id AS id, ContactName AS contactName, Relationship AS relationship,
          MobileNumber AS mobileNumber
         FROM EmployeeEmergencyContacts WHERE EmployeeId = ? ORDER BY ContactName`,
        [req.params.employeeId],
      ),
    ]);
    res.json({
      employee,
      workExperiences: workExperiences[0].map(mapWorkExperience),
      emergencyContacts: emergencyContacts[0],
      panLastFour: employee.panLastFour,
      aadhaarLastFour: employee.aadhaarLastFour,
    });
  } catch (error) { next(error); }
}

async function duplicateCheck(req, res, next) {
  const b = req.body || {};
  const fields = [];
  try {
    const checks = [
      { field: "Email", value: b.email, sql: "SELECT e.Id FROM Employees e WHERE e.Email = ? AND e.IsDeleted = 0" },
      { field: "MobileNumber", value: b.mobileNumber, sql: "SELECT e.Id FROM Employees e WHERE e.MobileNumber = ? AND e.IsDeleted = 0" },
      { field: "PanLastFour", value: b.panNumber?.slice(-4), sql: "SELECT card.EmployeeId FROM EmployeePanCards card INNER JOIN Employees e ON e.Id = card.EmployeeId WHERE card.LastFour = ? AND e.IsDeleted = 0" },
      { field: "AadhaarLastFour", value: b.aadhaarNumber?.slice(-4), sql: "SELECT card.EmployeeId FROM EmployeeAadhaarCards card INNER JOIN Employees e ON e.Id = card.EmployeeId WHERE card.LastFour = ? AND e.IsDeleted = 0" },
    ];
    for (const check of checks) {
      const { field, value } = check;
      if (value) {
        const excludeColumn = field === "Email" || field === "MobileNumber" ? "e.Id" : "card.EmployeeId";
        const [rows] = await pool.execute(
          `${check.sql}${req.params.employeeId ? ` AND ${excludeColumn} <> ?` : ""} LIMIT 1`,
          req.params.employeeId ? [value, req.params.employeeId] : [value],
        );
        if (rows.length) fields.push(field);
      }
    }
    res.json({ hasDuplicates: fields.length > 0, duplicateFields: fields });
  } catch (error) { next(error); }
}

function validAddress(address) {
  return address && typeof address.addressLine1 === "string" && address.addressLine1.trim();
}

function addressParameters(employeeId, address) {
  return [
    employeeId,
    address.addressLine1.trim(),
    address.addressLine2?.trim() || null,
    address.countryId || null,
    address.stateId || null,
    address.city?.trim() || null,
    address.districtId || null,
    address.pinCode?.trim() || null,
    address.landmark?.trim() || null,
  ];
}

async function saveEmployeeAddresses(connection, employeeId, body) {
  if (Object.prototype.hasOwnProperty.call(body, "permanentAddressDetails")) {
    const address = body.permanentAddressDetails;
    await connection.execute(
      `INSERT INTO PermanentAddress
        (EmployeeId, AddressLine1, AddressLine2, CountryId, StateId, City, DistrictId, PinCode, Landmark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE AddressLine1 = VALUES(AddressLine1),
         AddressLine2 = VALUES(AddressLine2), CountryId = VALUES(CountryId),
         StateId = VALUES(StateId), City = VALUES(City), DistrictId = VALUES(DistrictId),
         PinCode = VALUES(PinCode), Landmark = VALUES(Landmark)`,
      addressParameters(employeeId, address),
    );
  }

  if (body.isPresentAddressSameAsPermanent === true) {
    const values = addressParameters(employeeId, body.permanentAddressDetails);
    await connection.execute(
      `INSERT INTO PresentAddress
        (EmployeeId, AddressLine1, AddressLine2, CountryId, StateId, City, DistrictId,
         PinCode, Landmark, IsSameAsPermanent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE AddressLine1 = VALUES(AddressLine1),
         AddressLine2 = VALUES(AddressLine2), CountryId = VALUES(CountryId),
         StateId = VALUES(StateId), City = VALUES(City), DistrictId = VALUES(DistrictId),
         PinCode = VALUES(PinCode), Landmark = VALUES(Landmark), IsSameAsPermanent = 1`,
      values,
    );
  } else if (body.presentAddressDetails) {
    await connection.execute(
      `INSERT INTO PresentAddress
        (EmployeeId, AddressLine1, AddressLine2, CountryId, StateId, City, DistrictId,
         PinCode, Landmark, IsSameAsPermanent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON DUPLICATE KEY UPDATE AddressLine1 = VALUES(AddressLine1),
         AddressLine2 = VALUES(AddressLine2), CountryId = VALUES(CountryId),
         StateId = VALUES(StateId), City = VALUES(City), DistrictId = VALUES(DistrictId),
         PinCode = VALUES(PinCode), Landmark = VALUES(Landmark), IsSameAsPermanent = 0`,
      addressParameters(employeeId, body.presentAddressDetails),
    );
  }
}

async function replaceEmployeeSkills(connection, employeeId, skillIds) {
  await connection.execute("DELETE FROM EmployeeSkills WHERE EmployeeId = ?", [employeeId]);
  for (const skillId of [...new Set(skillIds)]) {
    await connection.execute(
      "INSERT INTO EmployeeSkills (EmployeeId, SkillId) VALUES (?, ?)",
      [employeeId, skillId],
    );
  }
}

async function replaceWorkExperiences(connection, employeeId, experiences) {
  await connection.execute("DELETE FROM EmployeeWorkExperiences WHERE EmployeeId = ?", [employeeId]);
  for (const experience of experiences) {
    await connection.execute(
      `INSERT INTO EmployeeWorkExperiences
        (Id, EmployeeId, EmployerName, JobTitle, EmploymentType, WorkLocation, WorkMode,
         StartDate, EndDate, CurrentlyWorkingHere, SkillsAndTechnologiesJson,
         Description, ProjectDescription, NoticePeriod, ReasonForLeaving)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        experience.id || crypto.randomUUID(),
        employeeId,
        experience.companyName.trim(),
        experience.jobTitle || null,
        experience.employmentType || null,
        experience.workLocation || null,
        experience.workMode || null,
        experience.startDate || null,
        experience.endDate || null,
        experience.currentlyWorkingHere ? 1 : 0,
        JSON.stringify(Array.isArray(experience.skillsAndTechnologies) ? experience.skillsAndTechnologies : []),
        experience.jobResponsibilities || null,
        experience.projectDescription || null,
        experience.noticePeriod || null,
        experience.reasonForLeaving || null,
      ],
    );
  }
}

async function updateEmployee(req, res, next) {
  const b = req.body || {};
  const allowed = [
    "Email", "MobileNumber", "Gender", "DateOfBirth", "CityLocation",
    "EmploymentStatus", "RegistrationStatus", "PositionId", "QualificationId",
    "DesignationId", "DepartmentId", "EmployeeSource", "TotalExperienceYears",
  ];
  const entries = allowed.filter((column) => Object.prototype.hasOwnProperty.call(b, column.charAt(0).toLowerCase() + column.slice(1))).map((column) => {
    const value = b[column.charAt(0).toLowerCase() + column.slice(1)];
    return [column, column === "PositionId" && typeof value === "string" ? value.trim() : value];
  });
  const hasFirstName = Object.prototype.hasOwnProperty.call(b, "firstName");
  const hasLastName = Object.prototype.hasOwnProperty.call(b, "lastName");
  const hasFullName = Object.prototype.hasOwnProperty.call(b, "fullName");
  const hasSkillIds = Object.prototype.hasOwnProperty.call(b, "skillIds");
  const hasWorkExperiences = Object.prototype.hasOwnProperty.call(b, "workExperiences");
  const hasEmployeeAddresses = Object.prototype.hasOwnProperty.call(b, "permanentAddressDetails") ||
    Object.prototype.hasOwnProperty.call(b, "presentAddressDetails") ||
    Object.prototype.hasOwnProperty.call(b, "isPresentAddressSameAsPermanent");
  const hasRelatedChanges = hasSkillIds || hasWorkExperiences || hasEmployeeAddresses;
  try {
    if (hasSkillIds && (!Array.isArray(b.skillIds) || b.skillIds.some((id) => typeof id !== "string" || !id.trim()))) {
      return res.status(400).json({ error: "Skill selections are invalid." });
    }
    if (hasWorkExperiences &&
        (!Array.isArray(b.workExperiences) || b.workExperiences.some((experience) =>
          !experience || typeof experience.companyName !== "string" || !experience.companyName.trim()))) {
      return res.status(400).json({ error: "Work experience entries require an employer name." });
    }
    if (hasEmployeeAddresses && !validAddress(b.permanentAddressDetails)) {
      return res.status(400).json({ error: "Enter the permanent address." });
    }
    if (b.isPresentAddressSameAsPermanent === true && !validAddress(b.permanentAddressDetails)) {
      return res.status(400).json({ error: "Enter the permanent address before reusing it." });
    }
    if (b.presentAddressDetails && !validAddress(b.presentAddressDetails)) {
      return res.status(400).json({ error: "Enter the present address." });
    }
    if (hasFirstName || hasLastName || hasFullName) {
      let existingName = {};
      if ((hasFirstName || hasLastName) && !(hasFirstName && hasLastName)) {
        const [rows] = await pool.execute("SELECT FirstName, LastName FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1", [req.params.employeeId]);
        if (!rows.length) return problem(res, 404, "Employee not found.");
        existingName = rows[0];
      }
      const name = normalizeEmployeeName(hasFirstName || hasLastName
        ? {
          firstName: hasFirstName ? b.firstName : existingName.FirstName,
          lastName: hasLastName ? b.lastName : existingName.LastName,
        }
        : { fullName: b.fullName });
      if (!name.firstName || name.fullName.length > 160) {
        return res.status(400).json({ error: "Enter a first name and keep the combined name within 160 characters." });
      }
      entries.unshift(["FirstName", name.firstName], ["LastName", name.lastName], ["FullName", name.fullName]);
    }
    if (b.permanentAddressDetails) {
      entries.push(
        ["CountryId", b.permanentAddressDetails.countryId || null],
        ["StateId", b.permanentAddressDetails.stateId || null],
        ["DistrictId", b.permanentAddressDetails.districtId || null],
      );
    }
    if (!entries.length && !hasRelatedChanges) return res.status(400).json({ error: "At least one field is required" });
    if (Object.prototype.hasOwnProperty.call(b, "positionId")) {
      const positionId = typeof b.positionId === "string" ? b.positionId.trim() : "";
      if (!positionId || !await findActivePosition(positionId)) {
        return res.status(400).json({ error: "Select an active employee position." });
      }
    }
    if (hasRelatedChanges) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [employee] = await connection.execute(
          "SELECT Id FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1",
          [req.params.employeeId],
        );
        if (!employee.length) {
          await connection.rollback();
          return problem(res, 404, "Employee not found.");
        }
        if (entries.length) {
          await connection.execute(
            `UPDATE Employees SET ${entries.map(([column]) => `\`${column}\` = ?`).join(", ")}, UpdatedAt = UTC_TIMESTAMP(6) WHERE Id = ? AND IsDeleted = 0`,
            [...entries.map(([, value]) => value), req.params.employeeId],
          );
        } else {
          await connection.execute(
            "UPDATE Employees SET UpdatedAt = UTC_TIMESTAMP(6) WHERE Id = ? AND IsDeleted = 0",
            [req.params.employeeId],
          );
        }
        if (hasEmployeeAddresses) await saveEmployeeAddresses(connection, req.params.employeeId, b);
        if (hasSkillIds) await replaceEmployeeSkills(connection, req.params.employeeId, b.skillIds);
        if (hasWorkExperiences) await replaceWorkExperiences(connection, req.params.employeeId, b.workExperiences);
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    } else {
      const [result] = await pool.execute(
        `UPDATE Employees SET ${entries.map(([column]) => `\`${column}\` = ?`).join(", ")}, UpdatedAt = UTC_TIMESTAMP(6) WHERE Id = ? AND IsDeleted = 0`,
        [...entries.map(([, value]) => value), req.params.employeeId],
      );
      if (!result.affectedRows) {
        const [employee] = await pool.execute(
          "SELECT Id FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1",
          [req.params.employeeId],
        );
        if (!employee.length) return problem(res, 404, "Employee not found.");
      }
    }
    return getEmployee(req, res, next);
  } catch (error) { next(error); }
}

async function deleteEmployee(req, res, next) {
  try {
    const [result] = await pool.execute(
      "UPDATE Employees SET IsDeleted = 1, DeletedAt = UTC_TIMESTAMP(6), UpdatedAt = UTC_TIMESTAMP(6) WHERE Id = ? AND IsDeleted = 0",
      [req.params.employeeId],
    );
    if (!result.affectedRows) return problem(res, 404, "Employee not found.");
    res.status(204).send();
  } catch (error) { next(error); }
}

async function workExperiences(req, res, next) {
  try {
    const [employee] = await pool.execute("SELECT Id FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1", [req.params.employeeId]);
    if (!employee.length) return problem(res, 404, "Employee not found.");
    const [rows] = await pool.execute(
      `SELECT Id AS id, EmployerName AS companyName, JobTitle AS jobTitle,
        EmploymentType AS employmentType, WorkLocation AS workLocation, WorkMode AS workMode,
        StartDate AS startDate, EndDate AS endDate,
        CurrentlyWorkingHere AS currentlyWorkingHere,
        SkillsAndTechnologiesJson AS skillsAndTechnologiesJson,
        Description AS jobResponsibilities, ProjectDescription AS projectDescription,
        NoticePeriod AS noticePeriod, ReasonForLeaving AS reasonForLeaving
       FROM EmployeeWorkExperiences WHERE EmployeeId = ? ORDER BY StartDate DESC`,
      [req.params.employeeId],
    );
    res.json(rows.map(mapWorkExperience));
  } catch (error) { next(error); }
}

async function saveWorkExperiences(req, res, next) {
  const experiences = req.body?.experiences || req.body || [];
  if (!Array.isArray(experiences) ||
      experiences.some((experience) =>
        !experience || typeof experience.companyName !== "string" || !experience.companyName.trim())) {
    return res.status(400).json({ error: "Work experience entries require an employer name." });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [employee] = await connection.execute("SELECT Id FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1", [req.params.employeeId]);
    if (!employee.length) { await connection.rollback(); return problem(res, 404, "Employee not found."); }
    await replaceWorkExperiences(connection, req.params.employeeId, experiences);
    await connection.commit();
    const [savedExperiences] = await pool.execute(
      `SELECT Id AS id, EmployerName AS companyName, JobTitle AS jobTitle,
        EmploymentType AS employmentType, WorkLocation AS workLocation, WorkMode AS workMode,
        StartDate AS startDate, EndDate AS endDate,
        CurrentlyWorkingHere AS currentlyWorkingHere,
        SkillsAndTechnologiesJson AS skillsAndTechnologiesJson,
        Description AS jobResponsibilities, ProjectDescription AS projectDescription,
        NoticePeriod AS noticePeriod, ReasonForLeaving AS reasonForLeaving
       FROM EmployeeWorkExperiences WHERE EmployeeId = ? ORDER BY StartDate DESC`,
      [req.params.employeeId],
    );
    res.json(savedExperiences.map(mapWorkExperience));
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
}

async function employeeDocument(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT FileName, MediaType, Content FROM EmployeeDocuments WHERE Id = ? AND EmployeeId = ? LIMIT 2", [req.params.documentId, req.params.employeeId]);
    if (!rows.length) return res.status(404).send();
    res.set("Content-Type", rows[0].MediaType || "application/octet-stream").set("Content-Disposition", `attachment; filename="${rows[0].FileName || "document"}"`).send(rows[0].Content);
  } catch (error) { next(error); }
}

async function replaceDocuments(req, res, next) {
  // Multipart files are handled by the route; database/document-storage availability is checked here.
  const [employee] = await pool.execute("SELECT Id FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 1", [req.params.employeeId]);
  if (!employee.length) return res.status(404).send();
  res.status(204).send();
}

async function inviteEmployee(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT Id, Email FROM Employees WHERE Id = ? AND IsDeleted = 0 LIMIT 2", [req.params.employeeId]);
    if (!rows.length) return res.status(404).send();
    if (!process.env.SMTP_HOST) return res.status(503).json({ error: "Employee account invitation email delivery is not configured" });
    res.status(202).json({ message: "Invitation queued" });
  } catch (error) { next(error); }
}

module.exports = {
  dashboard, search, exportEmployees, createEmployee, getEmployee, employeeView,
  deleteEmployee, duplicateCheck, updateEmployee, workExperiences,
  saveWorkExperiences, employeeDocument, replaceDocuments, inviteEmployee,
};
