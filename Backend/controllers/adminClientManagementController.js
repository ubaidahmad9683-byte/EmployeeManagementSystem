const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const pool = require("../config/database");
const { hasReferencingRecords } = require("../utils/referentialIntegrity");

const uploadRoot = process.env.UPLOAD_ROOT || "C:\\ERP\\Uploads";
const maxTotalDocumentSize = 25 * 1024 * 1024;
const allowedMediaTypes = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
]);

const clientSelect = `SELECT c.Id AS id, c.ClientCode AS clientCode, c.UserId AS userId,
    c.CompanyName AS companyName, c.ContactPersonName AS contactPersonName,
    c.MobileNumber AS mobileNumber, c.Email AS email, c.CompanyAddress AS companyAddress,
    c.PresentAddress AS presentAddress, c.CountryId AS countryId, c.StateId AS stateId,
    c.DistrictId AS districtId, c.GstNumber AS gstNumber,
    countryLookup.Name AS countryName, stateLookup.Name AS stateName, districtLookup.Name AS districtName,
    c.BusinessCategory AS businessCategory, c.RegistrationStatus AS registrationStatus,
    COALESCE(u.IsActive, 0) AS isActive, c.CreatedAt AS createdAt, c.UpdatedAt AS updatedAt,
    c.AssignedReviewerUserId AS assignedReviewerUserId,
    COALESCE(reviewerEmployee.FullName, reviewerUser.Email) AS assignedReviewerName
  FROM Clients AS c
  LEFT JOIN Countries AS countryLookup ON countryLookup.Id = c.CountryId
  LEFT JOIN States AS stateLookup ON stateLookup.Id = c.StateId
  LEFT JOIN Districts AS districtLookup ON districtLookup.Id = c.DistrictId
  LEFT JOIN AspNetUsers AS u ON u.Id = c.UserId
  LEFT JOIN AspNetUsers AS reviewerUser ON reviewerUser.Id = c.AssignedReviewerUserId
  LEFT JOIN Employees AS reviewerEmployee ON reviewerEmployee.UserId = c.AssignedReviewerUserId`;

function field(body, camelCase, pascalCase = camelCase[0].toUpperCase() + camelCase.slice(1)) {
  return String(body?.[camelCase] ?? body?.[pascalCase] ?? "").trim();
}

function readClientBody(body = {}) {
  return {
    companyName: field(body, "companyName"),
    contactPersonName: field(body, "contactPersonName"),
    mobileNumber: field(body, "mobileNumber"),
    email: field(body, "email"),
    companyAddress: field(body, "companyAddress"),
    presentAddress: field(body, "presentAddress"),
    countryId: field(body, "countryId"),
    stateId: field(body, "stateId"),
    districtId: field(body, "districtId"),
    gstNumber: field(body, "gstNumber") || null,
    businessCategory: field(body, "businessCategory"),
  };
}

function validateClient(client) {
  const errors = {};
  const required = [
    ["companyName", "Company name is required."],
    ["contactPersonName", "Contact person is required."],
    ["mobileNumber", "Mobile number is required."],
    ["email", "Email address is required."],
    ["companyAddress", "Company address is required."],
    ["presentAddress", "Present address is required."],
    ["countryId", "Country is required."],
    ["stateId", "State is required."],
    ["districtId", "District is required."],
    ["businessCategory", "Business category is required."],
  ];
  for (const [key, message] of required) {
    if (!client[key]) errors[key] = [message];
  }
  const maxLengths = {
    companyName: 200,
    contactPersonName: 160,
    mobileNumber: 32,
    email: 256,
    companyAddress: 500,
    presentAddress: 500,
    gstNumber: 32,
    businessCategory: 100,
  };
  for (const [key, maxLength] of Object.entries(maxLengths)) {
    if (client[key] && client[key].length > maxLength) {
      errors[key] = [`This field cannot exceed ${maxLength} characters.`];
    }
  }
  if (client.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email)) {
    errors.email = ["Enter a valid email address."];
  }
  return errors;
}

function documentsFromRequest(files = {}) {
  return [
    ...(files.panCard || []).map(file => ({ file, documentType: "PAN Card", maxSize: 2 * 1024 * 1024 })),
    ...(files.aadhaarCard || []).map(file => ({ file, documentType: "Aadhaar Card", maxSize: 2 * 1024 * 1024 })),
    ...(files.otherDocuments || []).map(file => ({ file, documentType: "Other Documents", maxSize: 5 * 1024 * 1024 })),
  ];
}

function validateDocuments(documents) {
  if (documents.length > 5) return "You can upload up to five documents.";
  if (documents.reduce((total, item) => total + item.file.size, 0) > maxTotalDocumentSize) {
    return "The combined document size cannot exceed 25 MB.";
  }
  for (const { file, documentType, maxSize } of documents) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowedMediaTypes.get(file.mimetype) !== extension) {
      return "Only PDF, JPEG, and PNG documents are allowed.";
    }
    if (file.size < 1 || file.size > maxSize) {
      return `${documentType} files must be between 1 byte and ${Math.floor(maxSize / 1024 / 1024)} MB.`;
    }
  }
  return "";
}

async function locationExists(database, client) {
  const [rows] = await database.execute(
    `SELECT d.Id
     FROM Countries AS c
     INNER JOIN States AS s ON s.CountryId = c.Id
     INNER JOIN Districts AS d ON d.StateId = s.Id
     WHERE c.Id = ? AND s.Id = ? AND d.Id = ?
     LIMIT 1`,
    [client.countryId, client.stateId, client.districtId],
  );
  return rows.length > 0;
}

async function getClientById(database, clientId) {
  const [rows] = await database.execute(`${clientSelect} WHERE c.Id = ? LIMIT 1`, [clientId]);
  if (!rows.length) return null;
  const [documents] = await database.execute(
    `SELECT cd.AttachmentId AS attachmentId, cd.DocumentType AS documentType,
            fa.OriginalFileName AS fileName, fa.MediaType AS mediaType,
            fa.ByteLength AS byteLength, cd.VerificationStatus AS verificationStatus,
            cd.VerifiedByUserId AS verifiedByUserId, cd.VerifiedAt AS verifiedAt,
            cd.VerificationRemarks AS remarks, fa.MalwareScanStatus AS malwareScanStatus,
            fa.UploadedAt AS uploadedAt
     FROM ClientDocuments AS cd
     INNER JOIN FileAttachments AS fa ON fa.Id = cd.AttachmentId
     WHERE cd.ClientId = ?
     ORDER BY fa.UploadedAt DESC`,
    [clientId],
  );
  return { ...rows[0], documents };
}

async function list(req, res, next) {
  const search = String(req.query.search ?? "").trim();
  const searchPattern = `%${search}%`;
  try {
    const [rows] = await pool.execute(
      `${clientSelect}
       ${search ? `WHERE c.CompanyName LIKE ? OR c.ClientCode LIKE ? OR c.ContactPersonName LIKE ? OR c.Email LIKE ? OR c.MobileNumber LIKE ?` : ""}
       ORDER BY c.CreatedAt DESC
       LIMIT 1000`,
      search ? [searchPattern, searchPattern, searchPattern, searchPattern, searchPattern] : [],
    );
    if (!rows.length) return res.json([]);
    const ids = rows.map(client => client.id);
    const [documents] = await pool.execute(
      `SELECT cd.ClientId AS clientId, cd.AttachmentId AS attachmentId,
              cd.DocumentType AS documentType, fa.OriginalFileName AS fileName,
              fa.MediaType AS mediaType, fa.ByteLength AS byteLength,
              cd.VerificationStatus AS verificationStatus, cd.VerifiedByUserId AS verifiedByUserId,
              cd.VerifiedAt AS verifiedAt, cd.VerificationRemarks AS remarks,
              fa.MalwareScanStatus AS malwareScanStatus, fa.UploadedAt AS uploadedAt
       FROM ClientDocuments AS cd
       INNER JOIN FileAttachments AS fa ON fa.Id = cd.AttachmentId
       WHERE cd.ClientId IN (${ids.map(() => "?").join(", ")})
       ORDER BY fa.UploadedAt DESC`,
      ids,
    );
    const documentsByClient = new Map();
    for (const document of documents) {
      const clientDocuments = documentsByClient.get(document.clientId) || [];
      const { clientId, ...clientDocument } = document;
      clientDocuments.push(clientDocument);
      documentsByClient.set(clientId, clientDocuments);
    }
    res.json(rows.map(client => ({
      ...client,
      documents: documentsByClient.get(client.id) || [],
    })));
  } catch (error) {
    next(error);
  }
}

async function get(req, res, next) {
  try {
    const client = await getClientById(pool, req.params.clientId);
    if (!client) return res.status(404).json({ error: "Client not found." });
    res.json(client);
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  const client = readClientBody(req.body);
  const errors = validateClient(client);
  if (Object.keys(errors).length) {
    return res.status(400).json({ status: 400, title: "Client details are invalid.", errors });
  }
  const documents = documentsFromRequest(req.files);
  const documentError = validateDocuments(documents);
  if (documentError) return res.status(400).json({ status: 400, title: documentError });

  let connection;
  let transactionOpen = false;
  let committed = false;
  const writtenFiles = [];
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    if (!(await locationExists(connection, client))) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(400).json({
        status: 400,
        title: "The selected district does not belong to the selected state and country.",
        errors: { districtId: ["Choose a valid country, state, and district."] },
      });
    }
    const [existing] = await connection.execute(
      "SELECT Id FROM Clients WHERE LOWER(Email) = LOWER(?) LIMIT 1",
      [client.email],
    );
    if (existing.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(409).json({
        status: 409,
        title: "A client with this email already exists.",
      });
    }

    const clientId = crypto.randomUUID();
    const clientCode = `CL-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    await connection.execute(
      `INSERT INTO Clients
        (Id, ClientCode, UserId, CompanyName, ContactPersonName, MobileNumber, Email,
         CompanyAddress, PresentAddress, CountryId, StateId, DistrictId, GstNumber,
         BusinessCategory, RegistrationStatus, CreatedAt, Version)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', UTC_TIMESTAMP(6), ?)`,
      [
        clientId, clientCode, client.companyName, client.contactPersonName, client.mobileNumber,
        client.email, client.companyAddress, client.presentAddress, client.countryId,
        client.stateId, client.districtId, client.gstNumber, client.businessCategory, Buffer.alloc(8),
      ],
    );

    for (const { file, documentType } of documents) {
      const attachmentId = crypto.randomUUID();
      const extension = allowedMediaTypes.get(file.mimetype);
      const storageKey = `${attachmentId}${extension}`;
      const filePath = path.join(uploadRoot, storageKey);
      await fs.mkdir(uploadRoot, { recursive: true });
      await fs.writeFile(filePath, file.buffer, { flag: "wx" });
      writtenFiles.push(filePath);
      await connection.execute(
        `INSERT INTO FileAttachments
          (Id, StorageKey, OriginalFileName, MediaType, ByteLength, UploadedByUserId, UploadedAt, MalwareScanStatus)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6), 'Pending')`,
        [
          attachmentId, storageKey, path.basename(file.originalname), file.mimetype,
          file.size, req.user?.sub ?? null,
        ],
      );
      await connection.execute(
        `INSERT INTO ClientDocuments (Id, ClientId, AttachmentId, DocumentType, VerificationStatus)
         VALUES (?, ?, ?, ?, 'Pending')`,
        [crypto.randomUUID(), clientId, attachmentId, documentType],
      );
    }

    await connection.commit();
    transactionOpen = false;
    committed = true;
    const createdClient = await getClientById(pool, clientId);
    if (!createdClient) throw new Error("Created client could not be loaded.");
    res.status(201).json({ client: createdClient });
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    let cleanupError;
    for (const filePath of committed ? [] : writtenFiles) {
      try {
        await fs.rm(filePath, { force: true });
      } catch (fileError) {
        cleanupError ||= fileError;
      }
    }
    if (cleanupError) {
      return next(new AggregateError([error, cleanupError], "Client creation failed and an uploaded file could not be removed."));
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ status: 409, title: "A client with this email already exists." });
    }
    next(error);
  } finally {
    connection?.release();
  }
}

async function update(req, res, next) {
  const client = readClientBody(req.body);
  const errors = validateClient(client);
  if (Object.keys(errors).length) {
    return res.status(400).json({ status: 400, title: "Client details are invalid.", errors });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    if (!(await locationExists(connection, client))) {
      return res.status(400).json({
        status: 400,
        title: "The selected district does not belong to the selected state and country.",
        errors: { districtId: ["Choose a valid country, state, and district."] },
      });
    }
    const [existing] = await connection.execute(
      "SELECT Id FROM Clients WHERE LOWER(Email) = LOWER(?) AND Id <> ? LIMIT 1",
      [client.email, req.params.clientId],
    );
    if (existing.length) return res.status(409).json({ status: 409, title: "A client with this email already exists." });
    const [result] = await connection.execute(
      `UPDATE Clients
       SET CompanyName = ?, ContactPersonName = ?, MobileNumber = ?, Email = ?,
           CompanyAddress = ?, PresentAddress = ?, CountryId = ?, StateId = ?, DistrictId = ?,
           GstNumber = ?, BusinessCategory = ?, UpdatedAt = UTC_TIMESTAMP(6), Version = RANDOM_BYTES(8)
       WHERE Id = ?`,
      [
        client.companyName, client.contactPersonName, client.mobileNumber, client.email,
        client.companyAddress, client.presentAddress, client.countryId, client.stateId,
        client.districtId, client.gstNumber, client.businessCategory, req.params.clientId,
      ],
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Client not found." });
    const updatedClient = await getClientById(pool, req.params.clientId);
    if (!updatedClient) throw new Error("Updated client could not be loaded.");
    res.json(updatedClient);
  } catch (error) {
    next(error);
  } finally {
    connection?.release();
  }
}

async function remove(req, res, next) {
  let connection;
  let transactionOpen = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [clients] = await connection.execute(
      "SELECT Id, UserId FROM Clients WHERE Id = ? FOR UPDATE",
      [req.params.clientId],
    );
    if (!clients.length) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(404).json({ error: "Client not found." });
    }

    if (clients[0].UserId || await hasReferencingRecords(connection, "Clients", "Id", req.params.clientId)) {
      await connection.rollback();
      transactionOpen = false;
      return res.status(409).json({
        error: "This client has an account or related records and cannot be deleted. Deactivate it to preserve linked data.",
      });
    }

    await connection.execute("DELETE FROM Clients WHERE Id = ?", [req.params.clientId]);
    await connection.commit();
    transactionOpen = false;
    res.status(204).send();
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({
        error: "This client has related records and cannot be deleted. Deactivate it to preserve linked data.",
      });
    }
    next(error);
  } finally {
    connection?.release();
  }
}

module.exports = { list, get, create, update, remove };
