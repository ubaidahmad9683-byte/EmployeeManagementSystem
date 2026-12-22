const crypto = require("crypto");
const bcrypt = require("bcrypt");
const pool = require("../config/database");

const problem = (res, status, title, detail) => res.status(status).json({ status, title, ...(detail ? { detail } : {}) });

async function createClientAccount(connection, body, status = "Submitted") {
  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  if (!email || !password) throw Object.assign(new Error("Email and password are required"), { statusCode: 400 });
  const [existing] = await connection.execute("SELECT Id FROM AspNetUsers WHERE LOWER(COALESCE(NormalizedEmail, Email)) = LOWER(?) LIMIT 1", [email]);
  if (existing.length) throw Object.assign(new Error("A client account already exists for this email."), { code: "EMAIL_EXISTS" });
  const userId = crypto.randomUUID();
  const clientId = crypto.randomUUID();
  const clientCode = body.clientCode || `C${Date.now().toString().slice(-10)}`;
  await connection.execute(
    `INSERT INTO AspNetUsers (Id, UserName, NormalizedUserName, Email, NormalizedEmail, PasswordHash,
      SecurityStamp, IsActive, CreatedAt, ClientAccountStatus)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, UTC_TIMESTAMP(), ?)`,
    [userId, email, email.toUpperCase(), email, email.toUpperCase(),
     await bcrypt.hash(password, 10), crypto.randomUUID(), "PendingApproval"],
  );
  await connection.execute(
    `INSERT INTO Clients (Id, ClientCode, UserId, CompanyName, ContactPersonName, MobileNumber, Email,
     CompanyAddress, GstNumber, BusinessCategory, RegistrationStatus)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [clientId, clientCode, userId, body.companyName || "", body.contactPersonName || "", body.mobileNumber || "",
     email, body.companyAddress || "", body.gstNumber || null, body.businessCategory || null, status],
  );
  return { userId, clientId, clientCode };
}

async function register(req, res, next) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const account = await createClientAccount(connection, req.body);
    await connection.commit();
    res.status(201).location(`/api/v1/clients/${account.clientId}`).json({
      clientId: account.clientId, clientCode: account.clientCode, email: req.body.email,
      status: "Submitted",
    });
  } catch (error) {
    await connection.rollback();
    if (error.code === "EMAIL_EXISTS") return problem(res, 409, "A client account already exists for this email.", error.message);
    if (error.statusCode === 400) return problem(res, 400, "Client registration failed.", error.message);
    next(error);
  } finally { connection.release(); }
}

async function saveDraft(req, res, next) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const account = await createClientAccount(connection, req.body, "Draft");
    await connection.commit();
    res.json({ clientId: account.clientId, clientCode: account.clientCode, email: req.body.email, status: "Draft" });
  } catch (error) {
    await connection.rollback();
    if (error.code === "EMAIL_EXISTS") return problem(res, 409, "A draft could not be saved with these credentials.", error.message);
    next(error);
  } finally { connection.release(); }
}

async function resumeDraft(req, res, next) {
  try {
    const email = String(req.body.email || "").trim();
    const [users] = await pool.execute("SELECT Id, PasswordHash FROM AspNetUsers WHERE LOWER(COALESCE(NormalizedEmail, Email)) = LOWER(?) LIMIT 1", [email]);
    if (!users.length || !(await bcrypt.compare(String(req.body.password || ""), users[0].PasswordHash || ""))) return problem(res, 404, "Registration draft not found.", "Check your email and password, then try again.");
    const [clients] = await pool.execute("SELECT Id, ClientCode, RegistrationStatus FROM Clients WHERE UserId = ? AND RegistrationStatus = 'Draft' LIMIT 1", [users[0].Id]);
    if (!clients.length) return problem(res, 404, "Registration draft not found.", "Check your email and password, then try again.");
    res.json({ clientId: clients[0].Id, clientCode: clients[0].ClientCode, email, status: clients[0].RegistrationStatus });
  } catch (error) { next(error); }
}

async function registerWithDocuments(req, res, next) {
  return register(req, res, next);
}

async function registrationStatus(req, res, next) {
  try {
    const [rows] = await pool.execute(
      "SELECT Id, ClientCode, Email, RegistrationStatus FROM Clients WHERE ClientCode = ? AND LOWER(Email) = LOWER(?) LIMIT 1",
      [req.query.clientCode, req.query.email],
    );
    if (!rows.length) return problem(res, 404, "Registration not found.", "Check the client code and registration email, then try again.");
    res.json({ clientId: rows[0].Id, clientCode: rows[0].ClientCode, email: rows[0].Email, status: rows[0].RegistrationStatus });
  } catch (error) { next(error); }
}

async function resubmitRegistration(req, res, next) {
  try {
    const [rows] = await pool.execute(
      "SELECT c.Id, c.UserId, u.PasswordHash FROM Clients c JOIN AspNetUsers u ON u.Id = c.UserId WHERE c.ClientCode = ? AND LOWER(c.Email) = LOWER(?) LIMIT 1",
      [req.body.ClientCode || req.body.clientCode, req.body.Email || req.body.email],
    );
    if (!rows.length) return problem(res, 404, "Registration not found.", "Check the application code and registration credentials.");
    if (!(await bcrypt.compare(String(req.body.Password || req.body.password || ""), rows[0].PasswordHash || ""))) {
      return problem(res, 404, "Registration not found.", "Check the application code and registration credentials.");
    }
    await pool.execute(
      "UPDATE Clients SET ContactPersonName=?, MobileNumber=?, CompanyAddress=?, RegistrationStatus='Resubmitted', UpdatedAt=UTC_TIMESTAMP() WHERE Id=?",
      [req.body.ContactPersonName || req.body.contactPersonName, req.body.MobileNumber || req.body.mobileNumber,
       req.body.CompanyAddress || req.body.companyAddress, rows[0].Id],
    );
    res.json({ clientId: rows[0].Id, status: "Resubmitted" });
  } catch (error) { next(error); }
}

async function dashboard(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT * FROM Clients WHERE UserId = ? LIMIT 1", [req.user.sub]);
    if (!rows.length) return problem(res, 404, "Client profile not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
}

module.exports = { register, saveDraft, resumeDraft, registerWithDocuments, registrationStatus, resubmitRegistration, dashboard };
