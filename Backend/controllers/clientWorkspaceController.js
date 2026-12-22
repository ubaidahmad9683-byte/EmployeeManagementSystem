const crypto = require("crypto");
const pool = require("../config/database");

async function clientId(userId) {
  const [rows] = await pool.execute("SELECT Id FROM Clients WHERE UserId = ? LIMIT 1", [userId]);
  return rows[0]?.Id || null;
}
const problem = (res, status, title, detail) => res.status(status).json({ status, title, ...(detail ? { detail } : {}) });

async function profile(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT * FROM Clients WHERE UserId = ? LIMIT 1", [req.user.sub]);
    if (!rows.length) return problem(res, 404, "Client profile not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
}
async function updateProfile(req, res, next) {
  try {
    const [result] = await pool.execute(
      "UPDATE Clients SET ContactPersonName = ?, MobileNumber = ?, CompanyAddress = ?, UpdatedAt = UTC_TIMESTAMP() WHERE UserId = ?",
      [req.body.contactPersonName, req.body.mobileNumber, req.body.companyAddress, req.user.sub],
    );
    if (!result.affectedRows) return problem(res, 404, "Client profile not found.");
    const [rows] = await pool.execute("SELECT * FROM Clients WHERE UserId = ? LIMIT 1", [req.user.sub]);
    res.json(rows[0]);
  } catch (error) { next(error); }
}
async function requirements(req, res, next) {
  try {
    const id = await clientId(req.user.sub);
    if (!id) return problem(res, 404, "Client profile not found.");
    const [rows] = await pool.execute("SELECT * FROM ManpowerRequirements WHERE ClientId = ? ORDER BY SubmittedAt DESC", [id]);
    res.json(rows);
  } catch (error) { next(error); }
}
async function createRequirement(req, res, next) {
  try {
    const id = await clientId(req.user.sub);
    if (!id) return problem(res, 404, "Client profile not found.");
    const requirementId = crypto.randomUUID();
    await pool.execute(
      `INSERT INTO ManpowerRequirements (Id, ClientId, JobRole, Description, RequiredCount,
       RequiredExperienceYears, WorkLocation, JoiningDate, ShiftDetails, Status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'New')`,
      [requirementId, id, req.body.jobRole, req.body.description || null, req.body.requiredCount,
       req.body.requiredExperienceYears ?? null, req.body.workLocation, req.body.joiningDate || null, req.body.shiftDetails || null],
    );
    const [rows] = await pool.execute("SELECT * FROM ManpowerRequirements WHERE Id = ?", [requirementId]);
    res.status(201).json(rows[0]);
  } catch (error) { next(error); }
}
async function updateRequirement(req, res, next) {
  try {
    const id = await clientId(req.user.sub);
    const [result] = await pool.execute(
      `UPDATE ManpowerRequirements SET JobRole=?, Description=?, RequiredCount=?,
       RequiredExperienceYears=?, WorkLocation=?, JoiningDate=?, ShiftDetails=?
       WHERE Id=? AND ClientId=? AND Status='New'`,
      [req.body.jobRole, req.body.description || null, req.body.requiredCount, req.body.requiredExperienceYears ?? null,
       req.body.workLocation, req.body.joiningDate || null, req.body.shiftDetails || null, req.params.requirementId, id],
    );
    if (!result.affectedRows) return problem(res, 409, "Requirement cannot be updated.");
    const [rows] = await pool.execute("SELECT * FROM ManpowerRequirements WHERE Id=?", [req.params.requirementId]);
    res.json(rows[0]);
  } catch (error) { next(error); }
}

async function genericTable(table, req, res, next) {
  try {
    const id = await clientId(req.user.sub);
    if (!id) return problem(res, 404, "Client profile not found.");
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE ClientId = ?`, [id]);
    res.json(rows);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(error);
  }
}

const approval = async (req, res, next) => genericTable("ClientApprovalApplications", req, res, next);
const approvalHistory = async (req, res, next) => genericTable("ClientApprovalHistory", req, res, next);
const invoices = async (req, res, next) => genericTable("Invoices", req, res, next);
const billing = async (req, res, next) => genericTable("BillingRecords", req, res, next);
const safetySlips = async (req, res, next) => genericTable("SafetySlips", req, res, next);
const performance = async (req, res, next) => genericTable("ClientPerformance", req, res, next);
const referrals = async (req, res, next) => {
  try {
    const [rows] = await pool.execute("SELECT * FROM Referrals WHERE ReferrerUserId = ? ORDER BY SubmittedAt DESC", [req.user.sub]);
    res.json(rows);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(error);
  }
};
async function download(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT FileName, ContentType, Content FROM Attachments WHERE Id = ? LIMIT 1", [req.params.invoiceId || req.params.safetySlipId]);
    if (!rows.length) return problem(res, 404, "Document not found.");
    res.type(rows[0].ContentType || "application/octet-stream").attachment(rows[0].FileName || "document").send(rows[0].Content);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return problem(res, 404, "Document not found.");
    next(error);
  }
}
const downloadInvoice = download;
const downloadSafetySlip = download;
async function resubmitApproval(req, res, next) {
  try {
    const [result] = await pool.execute(
      `UPDATE Clients SET ContactPersonName=?, MobileNumber=?, CompanyAddress=?,
       RegistrationStatus='Resubmitted', UpdatedAt=UTC_TIMESTAMP() WHERE UserId=?`,
      [req.body.contactPersonName, req.body.mobileNumber, req.body.companyAddress, req.user.sub],
    );
    if (!result.affectedRows) return problem(res, 404, "Registration not found.");
    const [rows] = await pool.execute("SELECT * FROM Clients WHERE UserId=? LIMIT 1", [req.user.sub]);
    res.json(rows[0]);
  } catch (error) { next(error); }
}
async function createReferral(req, res, next) {
  try {
    const referralId = crypto.randomUUID();
    await pool.execute(
      `INSERT INTO Referrals (Id, ReferrerUserId, Category, ReferredName, ReferredContact, Details, Status)
       VALUES (?, ?, ?, ?, ?, ?, 'Submitted')`,
      [referralId, req.user.sub, req.body.category, req.body.referredName, req.body.referredContact || null, req.body.details || null],
    );
    const [rows] = await pool.execute("SELECT * FROM Referrals WHERE Id=?", [referralId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Referrals schema is not available" });
    next(error);
  }
}
async function updateReferral(req, res, next) {
  try {
    const [result] = await pool.execute(
      `UPDATE Referrals SET Category=?, ReferredName=?, ReferredContact=?, Details=?
       WHERE Id=? AND ReferrerUserId=? AND Status='Submitted'`,
      [req.body.category, req.body.referredName, req.body.referredContact || null, req.body.details || null,
       req.params.referralId, req.user.sub],
    );
    if (!result.affectedRows) return problem(res, 409, "Referral cannot be updated.");
    const [rows] = await pool.execute("SELECT * FROM Referrals WHERE Id=?", [req.params.referralId]);
    res.json(rows[0]);
  } catch (error) { next(error); }
}

module.exports = { profile, approval, approvalHistory, resubmitApproval, updateProfile, requirements, createRequirement, updateRequirement,
  invoices, billing, downloadInvoice, safetySlips, downloadSafetySlip, performance, referrals, createReferral, updateReferral };
