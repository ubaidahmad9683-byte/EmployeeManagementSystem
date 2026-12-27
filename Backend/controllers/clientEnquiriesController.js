const crypto = require("crypto");
const pool = require("../config/database");
const { rollbackAfterFailure } = require("../utils/transaction");

function problem(res, status, title, detail) {
  return res.status(status).json({ status, title, ...(detail ? { detail } : {}) });
}

async function submit(req, res, next) {
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    const b = req.body || {};
    let requirements = [];
    try { requirements = b.RequirementsJson ? JSON.parse(b.RequirementsJson) : []; }
    catch { return res.status(400).json({ status: 400, title: "One or more enquiry details are invalid.", errors: { RequirementsJson: ["Requirement details are invalid."] } }); }
    const required = ["CompanyType", "CompanyName", "Location", "ContactPersonName", "ContactPersonPosition", "ContactNumber", "Email"];
    const missing = required.filter((key) => !String(b[key] || "").trim());
    if (missing.length) return res.status(400).json({ status: 400, title: "One or more enquiry details are invalid.", errors: Object.fromEntries(missing.map((key) => [key, ["Required"]])) });

    const id = crypto.randomUUID();
    await connection.beginTransaction();
    transactionOpen = true;
    await connection.execute(
      `INSERT INTO ClientEnquiries (Id, CompanyType, OtherCompanyType, CompanyName, Location,
       ContactPersonName, ContactPersonPosition, ContactNumber, Email, RequirementAvailable)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, b.CompanyType, b.OtherCompanyType || null, b.CompanyName, b.Location, b.ContactPersonName,
       b.ContactPersonPosition, b.ContactNumber, b.Email, b.RequirementAvailable === "false" ? 0 : 1],
    );
    for (const r of requirements) {
      await connection.execute(
        `INSERT INTO Requirements (Id, ClientEnquiryId, Category, OtherCategory, Quantity,
         WorkingShift, WorkingHours, SalaryRange, ExperienceRequirement)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), id, r.category || r.Category || "", r.otherCategory || r.OtherCategory || null,
         Number(r.quantity || r.Quantity || 0), r.workingShift || r.WorkingShift || "",
         Number(r.workingHours || r.WorkingHours || 0), r.salaryRange || r.SalaryRange || "",
         r.experienceRequirement || r.ExperienceRequirement || ""],
      );
    }
    await connection.commit();
    transactionOpen = false;
    res.status(201).json({ id, companyType: b.CompanyType, companyName: b.CompanyName,
      location: b.Location, contactPersonName: b.ContactPersonName, contactPersonPosition: b.ContactPersonPosition,
      contactNumber: b.ContactNumber, email: b.Email, requirementAvailable: b.RequirementAvailable !== "false", requirements });
  } catch (error) {
    if (transactionOpen) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Client enquiry submission");
      if (rollbackError) return next(rollbackError);
    }
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "Duplicate manpower requirement.", "A duplicate requirement already exists.");
    next(error);
  } finally { connection.release(); }
}

module.exports = { submit };
