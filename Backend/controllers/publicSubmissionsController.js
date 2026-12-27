const crypto = require("node:crypto");
const pool = require("../config/database");
const { rollbackAfterFailure } = require("../utils/transaction");

function text(value, maximumLength) {
  return typeof value === "string" ? value.trim().slice(0, maximumLength) : "";
}

function addRequiredTextError(errors, name, value, maximumLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maximumLength) {
    errors[name] = ["Enter a valid value."];
  }
}

function parseStringList(value, maximumLength) {
  const values = value == null ? [] : Array.isArray(value) ? value : [value];
  if (values.some(item => typeof item !== "string" || !item.trim() || item.trim().length > maximumLength)) {
    return null;
  }
  return [...new Set(values.map(item => item.trim()))];
}

function parseNullableNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function parseNullableInteger(value, maximum) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= maximum ? number : undefined;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function sendValidationError(res, title, errors) {
  return res.status(400).json({ status: 400, title, errors });
}

function validateClientEnquiry(body) {
  const errors = {};
  for (const [name, maximumLength] of [
    ["companyType", 40],
    ["companyName", 200],
    ["location", 200],
    ["contactPersonName", 160],
    ["contactPersonPosition", 120],
    ["contactNumber", 32],
    ["email", 256],
  ]) {
    addRequiredTextError(errors, name, body[name], maximumLength);
  }

  const companyType = text(body.companyType, 40);
  const otherCompanyType = text(body.otherCompanyType, 100);
  if (companyType === "Other" && !otherCompanyType) {
    errors.otherCompanyType = ["Enter the company type."];
  }
  if (typeof body.requirementAvailable !== "boolean") {
    errors.requirementAvailable = ["Choose whether requirements are available."];
  }
  const contactNumber = text(body.contactNumber, 32);
  if (contactNumber && !/^[+0-9() .-]{7,32}$/.test(contactNumber)) {
    errors.contactNumber = ["Enter a valid contact number."];
  }
  const email = text(body.email, 256);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = ["Enter a valid email address."];
  }

  const requirements = [];
  if (body.requirementAvailable === true) {
    if (!Array.isArray(body.requirements) || body.requirements.length === 0) {
      errors.requirements = ["Add at least one requirement."];
    } else {
      body.requirements.forEach((requirement, index) => {
        const prefix = `requirements.${index}`;
        if (!requirement || typeof requirement !== "object" || Array.isArray(requirement)) {
          errors.requirements = ["Enter valid requirement details."];
          return;
        }
        for (const [name, maximumLength] of [
          ["category", 40],
          ["workingShift", 20],
          ["salaryRange", 40],
          ["experienceRequirement", 40],
        ]) {
          addRequiredTextError(errors, `${prefix}.${name}`, requirement[name], maximumLength);
        }
        const category = text(requirement.category, 40);
        const otherCategory = text(requirement.otherCategory, 100);
        if (category === "Other" && !otherCategory) {
          errors[`${prefix}.otherCategory`] = ["Enter the requirement type."];
        }
        const quantity = Number(requirement.quantity);
        const workingHours = Number(requirement.workingHours);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
          errors[`${prefix}.quantity`] = ["Enter a valid quantity."];
        }
        if (!Number.isInteger(workingHours) || workingHours < 1 || workingHours > 24) {
          errors[`${prefix}.workingHours`] = ["Enter valid working hours."];
        }
        requirements.push({
          category,
          otherCategory: category === "Other" ? otherCategory || null : null,
          quantity,
          workingShift: text(requirement.workingShift, 20),
          workingHours,
          salaryRange: text(requirement.salaryRange, 40),
          experienceRequirement: text(requirement.experienceRequirement, 40),
        });
      });
    }
  }
  return {
    errors,
    value: {
      companyType,
      otherCompanyType: companyType === "Other" ? otherCompanyType : null,
      companyName: text(body.companyName, 200),
      location: text(body.location, 200),
      contactPersonName: text(body.contactPersonName, 160),
      contactPersonPosition: text(body.contactPersonPosition, 120),
      contactNumber,
      email,
      requirementAvailable: body.requirementAvailable === true,
      requirements: body.requirementAvailable === true ? requirements : [],
    },
  };
}

async function updateClientEnquiry(req, res, next) {
  const { errors, value } = validateClientEnquiry(req.body || {});
  if (Object.keys(errors).length) {
    return sendValidationError(res, "One or more enquiry details are invalid.", errors);
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT Id, SubmittedAt, AadhaarCardAttachmentId, PanCardAttachmentId
       FROM ClientEnquiries WHERE Id = ? FOR UPDATE`,
      [req.params.enquiryId],
    );
    if (!rows.length) {
      const rollbackError = await rollbackAfterFailure(
        connection,
        new Error("Client enquiry was not found."),
        "Client enquiry update",
      );
      if (rollbackError) return next(rollbackError);
      transactionStarted = false;
      return res.status(404).json({ error: "Not found" });
    }
    const record = rows[0];
    await connection.execute(
      `UPDATE ClientEnquiries
       SET CompanyType = ?, OtherCompanyType = ?, CompanyName = ?, Location = ?,
           ContactPersonName = ?, ContactPersonPosition = ?, ContactNumber = ?, Email = ?,
           RequirementAvailable = ?
       WHERE Id = ?`,
      [
        value.companyType,
        value.otherCompanyType,
        value.companyName,
        value.location,
        value.contactPersonName,
        value.contactPersonPosition,
        value.contactNumber,
        value.email,
        value.requirementAvailable ? 1 : 0,
        req.params.enquiryId,
      ],
    );
    await connection.execute("DELETE FROM Requirements WHERE ClientEnquiryId = ?", [req.params.enquiryId]);
    const requirements = [];
    for (const requirement of value.requirements) {
      const id = crypto.randomUUID();
      await connection.execute(
        `INSERT INTO Requirements
         (Id, ClientEnquiryId, Category, OtherCategory, Quantity, WorkingShift, WorkingHours, SalaryRange, ExperienceRequirement)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.enquiryId,
          requirement.category,
          requirement.otherCategory,
          requirement.quantity,
          requirement.workingShift,
          requirement.workingHours,
          requirement.salaryRange,
          requirement.experienceRequirement,
        ],
      );
      requirements.push({ id, ...requirement });
    }
    await connection.commit();
    transactionStarted = false;
    return res.json({
      id: req.params.enquiryId,
      ...value,
      submittedAt: record.SubmittedAt,
      hasAadhaarCardPhoto: Boolean(record.AadhaarCardAttachmentId),
      hasPanCardPhoto: Boolean(record.PanCardAttachmentId),
      requirements,
    });
  } catch (error) {
    if (transactionStarted) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Client enquiry update");
      if (rollbackError) return next(rollbackError);
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ status: 409, title: "Duplicate manpower requirement." });
    }
    return next(error);
  } finally {
    connection?.release();
  }
}

function validateEmployeeApplication(body, file) {
  const errors = {};
  for (const [name, maximumLength] of [
    ["FullName", 160],
    ["Gender", 30],
    ["ContactNumber", 32],
    ["Email", 256],
    ["Address", 500],
    ["Qualification", 200],
    ["ExperienceType", 20],
  ]) {
    addRequiredTextError(errors, name, body[name], maximumLength);
  }

  const fullName = text(body.FullName, 160);
  const dateOfBirth = text(body.DateOfBirth, 10);
  if (!isValidDate(dateOfBirth)) errors.DateOfBirth = ["Enter a valid date of birth."];
  const contactNumber = text(body.ContactNumber, 32);
  if (contactNumber && !/^[+0-9() .-]{7,32}$/.test(contactNumber)) {
    errors.ContactNumber = ["Enter a valid contact number."];
  }
  const email = text(body.Email, 256);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.Email = ["Enter a valid email address."];
  }
  const experienceType = text(body.ExperienceType, 20);
  if (experienceType !== "Fresher" && experienceType !== "Experience") {
    errors.ExperienceType = ["Choose a valid experience type."];
  }

  const interestedIn = parseStringList(body.InterestedIn, 100);
  const preferredLocations = parseStringList(body.PreferredLocations, 160);
  if (!interestedIn?.length) errors.InterestedIn = ["Select at least one area of interest."];
  if (!preferredLocations?.length) errors.PreferredLocations = ["Select at least one preferred location."];

  const experienceYears = parseNullableInteger(body.ExperienceYears, 60);
  const experienceMonths = parseNullableInteger(body.ExperienceMonths, 11);
  if (experienceYears === undefined) errors.ExperienceYears = ["Enter valid experience years."];
  if (experienceMonths === undefined) errors.ExperienceMonths = ["Enter valid experience months."];
  if ((experienceYears === null) !== (experienceMonths === null)) {
    errors.ExperienceYears = ["Enter both years and months."];
  }
  if (experienceYears === 0 && experienceMonths === 0) {
    errors.ExperienceYears = ["Experience duration must be greater than zero."];
  }
  if (experienceType === "Fresher" && (experienceYears !== null || experienceMonths !== null)) {
    errors.ExperienceYears = ["Experience duration must be empty for a fresher."];
  }

  const recentSalary = parseNullableNumber(body.RecentSalary);
  const expectedSalary = parseNullableNumber(body.ExpectedSalary);
  if (recentSalary === undefined) errors.RecentSalary = ["Enter a valid recent salary."];
  if (expectedSalary === undefined) errors.ExpectedSalary = ["Enter a valid expected salary."];

  const removeResumeValue = body.RemoveResume;
  const removeResume = removeResumeValue === true || removeResumeValue === "true";
  if (removeResumeValue !== undefined && removeResumeValue !== true && removeResumeValue !== false &&
      removeResumeValue !== "true" && removeResumeValue !== "false") {
    errors.RemoveResume = ["Choose a valid resume action."];
  }
  if (file && !/\.(pdf|doc|docx)$/i.test(file.originalname || "")) {
    errors.Resume = ["Resume must be a PDF, DOC, or DOCX file."];
  }

  return {
    errors,
    value: {
      fullName,
      dateOfBirth,
      gender: text(body.Gender, 30),
      contactNumber,
      email,
      address: text(body.Address, 500),
      qualification: text(body.Qualification, 200),
      experienceType,
      experienceYears: experienceType === "Experience" ? experienceYears : null,
      experienceMonths: experienceType === "Experience" ? experienceMonths : null,
      recentSalary,
      expectedSalary,
      interestedIn: interestedIn || [],
      preferredLocations: preferredLocations || [],
      removeResume,
    },
  };
}

async function updateEmployeeApplication(req, res, next) {
  const { errors, value } = validateEmployeeApplication(req.body || {}, req.file);
  if (Object.keys(errors).length) {
    return sendValidationError(res, "One or more application fields are invalid.", errors);
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT Id, SubmittedAt, ResumeFileName, ExperienceYears, ExperienceMonths
       FROM PublicEmployeeApplications WHERE Id = ? FOR UPDATE`,
      [req.params.applicationId],
    );
    if (!rows.length) {
      const rollbackError = await rollbackAfterFailure(
        connection,
        new Error("Employee application was not found."),
        "Employee application update",
      );
      if (rollbackError) return next(rollbackError);
      transactionStarted = false;
      return res.status(404).json({ error: "Not found" });
    }
    const record = rows[0];
    if (value.experienceType === "Experience" &&
        value.experienceYears === null &&
        (record.ExperienceYears !== null || record.ExperienceMonths !== null)) {
      const rollbackError = await rollbackAfterFailure(
        connection,
        new Error("Employee application validation failed."),
        "Employee application update",
      );
      if (rollbackError) return next(rollbackError);
      transactionStarted = false;
      return sendValidationError(res, "One or more application fields are invalid.", {
        ExperienceYears: ["Enter both years and months."],
      });
    }

    const assignments = [
      "FullName = ?",
      "DateOfBirth = ?",
      "Gender = ?",
      "ContactNumber = ?",
      "Email = ?",
      "Address = ?",
      "Qualification = ?",
      "ExperienceType = ?",
      "ExperienceYears = ?",
      "ExperienceMonths = ?",
      "RecentSalary = ?",
      "ExpectedSalary = ?",
    ];
    const parameters = [
      value.fullName,
      value.dateOfBirth,
      value.gender,
      value.contactNumber,
      value.email,
      value.address,
      value.qualification,
      value.experienceType,
      value.experienceYears,
      value.experienceMonths,
      value.recentSalary,
      value.expectedSalary,
    ];
    if (req.file) {
      assignments.push("ResumeFileName = ?", "ResumeMediaType = ?", "ResumeData = ?");
      parameters.push(req.file.originalname, req.file.mimetype, req.file.buffer);
    } else if (value.removeResume) {
      assignments.push("ResumeFileName = NULL", "ResumeMediaType = NULL", "ResumeData = NULL");
    }
    parameters.push(req.params.applicationId);
    await connection.execute(
      `UPDATE PublicEmployeeApplications SET ${assignments.join(", ")} WHERE Id = ?`,
      parameters,
    );

    await connection.execute(
      "DELETE FROM PublicEmployeeApplicationInterests WHERE ApplicationId = ?",
      [req.params.applicationId],
    );
    for (const interest of value.interestedIn) {
      await connection.execute(
        "INSERT INTO PublicEmployeeApplicationInterests (Id, ApplicationId, InterestName) VALUES (?, ?, ?)",
        [crypto.randomUUID(), req.params.applicationId, interest],
      );
    }
    await connection.execute(
      "DELETE FROM PublicEmployeeApplicationLocations WHERE ApplicationId = ?",
      [req.params.applicationId],
    );
    for (const location of value.preferredLocations) {
      await connection.execute(
        "INSERT INTO PublicEmployeeApplicationLocations (Id, ApplicationId, LocationName) VALUES (?, ?, ?)",
        [crypto.randomUUID(), req.params.applicationId, location],
      );
    }
    await connection.commit();
    transactionStarted = false;
    return res.json({
      id: req.params.applicationId,
      ...value,
      submittedAt: record.SubmittedAt,
      resumeFileName: req.file ? req.file.originalname : value.removeResume ? null : record.ResumeFileName,
      hasAadhaarCardPhoto: false,
      hasPanCardPhoto: false,
    });
  } catch (error) {
    if (transactionStarted) {
      const rollbackError = await rollbackAfterFailure(connection, error, "Employee application update");
      if (rollbackError) return next(rollbackError);
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ status: 409, title: "Duplicate employee application." });
    }
    return next(error);
  } finally {
    connection?.release();
  }
}

module.exports = { updateClientEnquiry, updateEmployeeApplication };
