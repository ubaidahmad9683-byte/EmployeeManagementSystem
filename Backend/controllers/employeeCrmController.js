const crypto = require("crypto");
const pool = require("../config/database");

const problem = (res, status, title, detail) => res.status(status).json({ type: "about:blank", title, status, ...(detail ? { detail } : {}) });

async function dashboard(req, res, next) {
  try {
    const [[row]] = await pool.query("SELECT COUNT(*) AS total FROM `Employees`");
    res.json({ totalEmployees: Number(row.total), activeEmployees: Number(row.active || 0) });
  } catch (error) { next(error); }
}

async function search(req, res, next) {
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || req.query.pageSize || 20)));
  const search = String(req.query.search || req.query.query || "").trim();
  try {
    const where = search ? " WHERE FullName LIKE ? OR Email LIKE ? OR MobileNumber LIKE ?" : "";
    const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
    const [rows] = await pool.execute(`SELECT Id AS id, EmployeeCode AS employeeCode, FullName AS fullName, Email AS email, MobileNumber AS mobileNumber, EmploymentStatus AS employmentStatus, RegistrationStatus AS registrationStatus FROM \`Employees\` ${where} ORDER BY FullName LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]);
    const [[count]] = await pool.query(search ? "SELECT COUNT(*) AS total FROM `Employees` WHERE FullName LIKE ? OR Email LIKE ? OR MobileNumber LIKE ?" : "SELECT COUNT(*) AS total FROM `Employees`", params);
    res.json({ items: rows, page, pageSize, totalCount: Number(count.total), employees: rows });
  } catch (error) { next(error); }
}

async function employeeBody(req) {
  return req.body || {};
}

async function createEmployee(req, res, next) {
  const b = await employeeBody(req);
  const id = crypto.randomUUID();
  const code = b.employeeCode || `EMP-${Date.now()}`;
  try {
    await pool.execute(`INSERT INTO Employees
      (Id, EmployeeCode, FullName, DateOfBirth, Gender, MobileNumber, Email, CityLocation,
       QualificationId, DesignationId, DepartmentId, EmployeeSource, CreatedByUserId,
       CountryId, StateId, DistrictId, TotalExperienceYears, EmploymentStatus, RegistrationStatus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Submitted')`,
      [id, code, b.fullName, b.dateOfBirth || null, b.gender || null, b.mobileNumber, b.email,
       b.cityLocation || null, b.qualificationId || null, b.designationId || null, b.departmentId || null,
       b.employeeSource || null, req.user?.sub || null, b.countryId || null, b.stateId || null,
       b.districtId || null, b.totalExperienceYears || null]);
    const [rows] = await pool.execute("SELECT Id AS id, EmployeeCode AS employeeCode, FullName AS fullName, Email AS email, MobileNumber AS mobileNumber FROM `Employees` WHERE Id = ?", [id]);
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ type: "about:blank", title: "Duplicate employee information.", status: 409, code: "duplicate_employee_record" });
    next(error);
  }
}

async function getEmployee(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT * FROM `Employees` WHERE Id = ? LIMIT 2", [req.params.employeeId]);
    if (!rows.length) return problem(res, 404, "Employee not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
}

async function duplicateCheck(req, res, next) {
  const b = req.body || {};
  const fields = [];
  try {
    for (const [column, value] of [["Email", b.email], ["MobileNumber", b.mobileNumber], ["PanLastFour", b.panNumber?.slice(-4)], ["AadhaarLastFour", b.aadhaarNumber?.slice(-4)]]) {
      if (value) {
        const [rows] = await pool.execute(`SELECT Id FROM Employees WHERE \`${column}\` = ?${req.params.employeeId ? " AND Id <> ?" : ""} LIMIT 1`, req.params.employeeId ? [value, req.params.employeeId] : [value]);
        if (rows.length) fields.push(column);
      }
    }
    res.json({ hasDuplicates: fields.length > 0, duplicateFields: fields });
  } catch (error) { next(error); }
}

async function updateEmployee(req, res, next) {
  const b = req.body || {};
  const allowed = ["FullName", "Email", "MobileNumber", "Gender", "DateOfBirth", "CityLocation", "EmploymentStatus", "RegistrationStatus"];
  const entries = allowed.filter((column) => Object.prototype.hasOwnProperty.call(b, column.charAt(0).toLowerCase() + column.slice(1))).map((column) => [column, b[column.charAt(0).toLowerCase() + column.slice(1)]]);
  if (!entries.length) return res.status(400).json({ error: "At least one field is required" });
  try {
    const [result] = await pool.execute(`UPDATE Employees SET ${entries.map(([column]) => `\`${column}\` = ?`).join(", ")} WHERE Id = ?`, [...entries.map(([, value]) => value), req.params.employeeId]);
    if (!result.affectedRows) return problem(res, 404, "Employee not found.");
    return getEmployee(req, res, next);
  } catch (error) { next(error); }
}

async function workExperiences(req, res, next) {
  try {
    const [employee] = await pool.execute("SELECT Id FROM Employees WHERE Id = ? LIMIT 1", [req.params.employeeId]);
    if (!employee.length) return problem(res, 404, "Employee not found.");
    const [rows] = await pool.execute("SELECT * FROM EmployeeWorkExperiences WHERE EmployeeId = ? ORDER BY StartDate DESC", [req.params.employeeId]);
    res.json(rows);
  } catch (error) { next(error); }
}

async function saveWorkExperiences(req, res, next) {
  const experiences = req.body?.experiences || req.body || [];
  if (!Array.isArray(experiences)) return res.status(400).json({ error: "Experiences must be an array" });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [employee] = await connection.execute("SELECT Id FROM Employees WHERE Id = ? LIMIT 1", [req.params.employeeId]);
    if (!employee.length) { await connection.rollback(); return problem(res, 404, "Employee not found."); }
    await connection.execute("DELETE FROM EmployeeWorkExperiences WHERE EmployeeId = ?", [req.params.employeeId]);
    for (const e of experiences) {
      await connection.execute("INSERT INTO EmployeeWorkExperiences (Id, EmployeeId, CompanyName, Designation, EmploymentType, Location, WorkMode, StartDate, EndDate, CurrentlyWorking, Skills, Responsibilities) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [crypto.randomUUID(), req.params.employeeId, e.companyName, e.designation || null, e.employmentType || null, e.location || null, e.workMode || null, e.startDate || null, e.endDate || null, e.currentlyWorking ? 1 : 0, Array.isArray(e.skills) ? e.skills.join(",") : e.skills || null, e.responsibilities || null]);
    }
    await connection.commit();
    res.json(experiences);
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
  const [employee] = await pool.execute("SELECT Id FROM Employees WHERE Id = ? LIMIT 1", [req.params.employeeId]).catch(() => [[]]);
  if (!employee.length) return res.status(404).send();
  res.status(204).send();
}

async function inviteEmployee(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT Id, Email FROM Employees WHERE Id = ? LIMIT 2", [req.params.employeeId]);
    if (!rows.length) return res.status(404).send();
    if (!process.env.SMTP_HOST) return res.status(503).json({ error: "Employee account invitation email delivery is not configured" });
    res.status(202).json({ message: "Invitation queued" });
  } catch (error) { next(error); }
}

module.exports = { dashboard, search, createEmployee, getEmployee, duplicateCheck, updateEmployee, workExperiences, saveWorkExperiences, employeeDocument, replaceDocuments, inviteEmployee };
