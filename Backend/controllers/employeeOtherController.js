const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const pool = require("../config/database");
const { normalizeEmployeeName } = require("../utils/employeeName");

const problem = (res, status, title) => res.status(status).json({ type: "about:blank", title, status });

async function passportGet(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT * FROM PassportDetails WHERE EmployeeId = ? LIMIT 2", [req.params.employeeId]);
    if (!rows.length) return res.status(404).send();
    res.json(rows[0]);
  } catch (error) { next(error); }
}
async function passportSave(req, res, next) {
  const b = req.body || {};
  if (!b.passportNumber || !b.passportType || !b.issueDate || !b.expiryDate || b.expiryDate <= b.issueDate) return res.status(400).json({ title: "Passport expiry date must be later than issue date.", status: 400 });
  try {
    await pool.execute(`INSERT INTO PassportDetails (EmployeeId, PassportNumber, PassportType, IssueDate, ExpiryDate, PlaceOfIssue, IssuingCountry, Nationality)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE PassportNumber=VALUES(PassportNumber), PassportType=VALUES(PassportType), IssueDate=VALUES(IssueDate), ExpiryDate=VALUES(ExpiryDate), PlaceOfIssue=VALUES(PlaceOfIssue), IssuingCountry=VALUES(IssuingCountry), Nationality=VALUES(Nationality)`,
      [req.params.employeeId, b.passportNumber, b.passportType, b.issueDate, b.expiryDate, b.placeOfIssue || null, b.issuingCountry || null, b.nationality || null]);
    res.json({ employeeId: req.params.employeeId, ...b });
  } catch (error) {
    if (error.code === "ER_NO_REFERENCED_ROW_2") return res.status(404).send();
    next(error);
  }
}
async function passportDelete(req, res, next) {
  try { const [r] = await pool.execute("DELETE FROM PassportDetails WHERE EmployeeId = ?", [req.params.employeeId]); r.affectedRows ? res.status(204).send() : res.status(404).send(); } catch (error) { next(error); }
}
async function passportDocument(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT DocumentFileName AS FileName, DocumentMediaType AS MediaType, DocumentStorageKey AS StorageKey FROM PassportDetails WHERE EmployeeId = ? LIMIT 2", [req.params.employeeId]);
    if (!rows.length || !rows[0].StorageKey) return res.status(404).send();
    const root = process.env.UPLOAD_ROOT || "C:\\ERP\\Uploads";
    const candidates = [rows[0].StorageKey, path.join(root, rows[0].StorageKey)];
    const file = candidates.find((candidate) => fs.existsSync(candidate));
    if (!file) return res.status(404).json({ error: "Stored passport document not found" });
    res.type(rows[0].MediaType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${rows[0].FileName || "passport"}"`);
    res.sendFile(path.resolve(file));
  } catch (error) { next(error); }
}

async function registerEmployee(req, res, next) {
  const b = req.body || {};
  const name = normalizeEmployeeName(b);
  if (!name.firstName || name.fullName.length > 160) {
    return res.status(400).json({ error: "Enter a first name and keep the combined name within 160 characters." });
  }
  const id = crypto.randomUUID();
  try {
    const [result] = await pool.execute(`INSERT INTO Employees (Id, EmployeeCode, FirstName, LastName, FullName, DateOfBirth, Gender, MobileNumber, Email, PositionId, EmploymentStatus, RegistrationStatus)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, p.PositionId, 'Pending', 'Submitted' FROM Positions p
      WHERE p.PositionCode = 'EMPLOYEE' AND p.IsActive = 1 LIMIT 1`,
      [id, b.employeeCode || `EMP-${Date.now()}`, name.firstName, name.lastName, name.fullName, b.dateOfBirth || null, b.gender || null, b.mobileNumber, b.email]);
    if (!result.affectedRows) return res.status(503).json({ error: "Employee registration is unavailable because the default Employee position is not configured." });
    res.status(201).location(`/api/v1/crm/employees/${id}`).json({ employeeId: id });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ type: "about:blank", title: "Duplicate employee information.", status: 409, code: "duplicate_employee_record" });
    next(error);
  }
}

async function publicApplication(req, res, next) {
  const b = req.body || {};
  b.interestedIn = Array.isArray(b.interestedIn) ? b.interestedIn : (b.interestedIn ? [b.interestedIn] : []);
  b.preferredLocations = Array.isArray(b.preferredLocations) ? b.preferredLocations : (b.preferredLocations ? [b.preferredLocations] : []);
  const required = ["fullName", "dateOfBirth", "gender", "contactNumber", "email", "address", "qualification", "experienceType"];
  if (required.some((key) => b[key] === undefined || b[key] === null || b[key] === "")) return res.status(400).json({ title: "One or more application fields are invalid.", status: 400 });
  if (!Array.isArray(b.interestedIn) || !b.interestedIn.length || !Array.isArray(b.preferredLocations) || !b.preferredLocations.length) return res.status(400).json({ title: "Select at least one area of interest and preferred location.", status: 400 });
  const id = crypto.randomUUID();
  const resume = req.files?.resume?.[0];
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(`INSERT INTO PublicEmployeeApplications
      (Id, FullName, DateOfBirth, Gender, ContactNumber, Email, Address, Qualification,
       ExperienceType, ExperienceYears, ExperienceMonths, RecentSalary, ExpectedSalary,
       ResumeFileName, ResumeMediaType, ResumeData)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, b.fullName, b.dateOfBirth, b.gender, b.contactNumber, b.email, b.address, b.qualification,
       b.experienceType, b.experienceYears || null, b.experienceMonths || null, b.recentSalary || null, b.expectedSalary || null,
       resume?.originalname || null, resume?.mimetype || null, resume?.buffer || null]);
    for (const interest of b.interestedIn) await connection.execute("INSERT INTO PublicEmployeeApplicationInterests (Id, ApplicationId, InterestName) VALUES (?, ?, ?)", [crypto.randomUUID(), id, String(interest)]);
    for (const location of b.preferredLocations) await connection.execute("INSERT INTO PublicEmployeeApplicationLocations (Id, ApplicationId, LocationName) VALUES (?, ?, ?)", [crypto.randomUUID(), id, String(location)]);
    await connection.commit();
    res.status(201).json({ id, fullName: b.fullName, status: "Submitted" });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "Duplicate employee application.");
    next(error);
  } finally { connection.release(); }
}

module.exports = { passportGet, passportSave, passportDelete, passportDocument, registerEmployee, publicApplication };
