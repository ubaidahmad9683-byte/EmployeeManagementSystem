const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const controller = require("../controllers/publicSubmissionsController");

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

function connectionFor(record) {
  const queries = [];
  let committed = false;
  let rolledBack = false;
  let released = false;
  return {
    queries,
    get committed() { return committed; },
    get rolledBack() { return rolledBack; },
    get released() { return released; },
    async beginTransaction() {},
    async execute(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes("FOR UPDATE")) return [[record]];
      return [{ affectedRows: 1 }];
    },
    async commit() { committed = true; },
    async rollback() { rolledBack = true; },
    release() { released = true; },
  };
}

test("client enquiry updates its record and replaces requirements in one transaction", async () => {
  const original = pool.getConnection;
  const connection = connectionFor({
    Id: "enquiry-id",
    SubmittedAt: "2026-12-17T12:33:00Z",
    AadhaarCardAttachmentId: "aadhaar-id",
    PanCardAttachmentId: null,
  });
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await controller.updateClientEnquiry({
      params: { enquiryId: "enquiry-id" },
      body: {
        companyType: "Clinic",
        otherCompanyType: null,
        companyName: "Updated Clinic",
        location: "Mumbai",
        contactPersonName: "HR",
        contactPersonPosition: "HR Head",
        contactNumber: "111111111111",
        email: "hr@example.com",
        requirementAvailable: true,
        requirements: [{
          category: "Skilled",
          otherCategory: null,
          quantity: 3,
          workingShift: "Day",
          workingHours: 8,
          salaryRange: "20K+",
          experienceRequirement: "1 - 3 years",
        }],
      },
    }, res, error => { throw error; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.companyName, "Updated Clinic");
    assert.equal(res.body.requirements.length, 1);
    assert.equal(res.body.hasAadhaarCardPhoto, true);
    assert.equal(res.body.hasPanCardPhoto, false);
    assert.ok(connection.queries.some(({ sql }) => sql.includes("UPDATE ClientEnquiries")));
    assert.ok(connection.queries.some(({ sql }) => sql.includes("DELETE FROM Requirements")));
    assert.ok(connection.queries.some(({ sql }) => sql.includes("INSERT INTO Requirements")));
    assert.equal(connection.committed, true);
    assert.equal(connection.rolledBack, false);
    assert.equal(connection.released, true);
  } finally {
    pool.getConnection = original;
  }
});

test("employee application updates persist fields, repeated selections, and replacement resume", async () => {
  const original = pool.getConnection;
  const connection = connectionFor({
    Id: "application-id",
    SubmittedAt: "2026-12-17T12:30:00Z",
    ResumeFileName: "old.pdf",
    ExperienceYears: null,
    ExperienceMonths: null,
  });
  const resume = Buffer.from("resume bytes");
  pool.getConnection = async () => connection;
  try {
    const res = response();
    await controller.updateEmployeeApplication({
      params: { applicationId: "application-id" },
      body: {
        FullName: "Alex Applicant",
        DateOfBirth: "1995-03-26",
        Gender: "Male",
        ContactNumber: "8948309683",
        Email: "alex@example.com",
        Address: "Mumbai",
        Qualification: "MCA",
        ExperienceType: "Fresher",
        InterestedIn: ["Operations", "HR"],
        PreferredLocations: ["Pune", "Mumbai"],
        RecentSalary: "1200",
        ExpectedSalary: "5000",
        RemoveResume: "false",
      },
      file: { originalname: "updated.pdf", mimetype: "application/pdf", buffer: resume },
    }, res, error => { throw error; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.resumeFileName, "updated.pdf");
    assert.deepEqual(res.body.interestedIn, ["Operations", "HR"]);
    assert.deepEqual(res.body.preferredLocations, ["Pune", "Mumbai"]);
    const update = connection.queries.find(({ sql }) => sql.includes("UPDATE PublicEmployeeApplications"));
    assert.ok(update.sql.includes("ResumeFileName = ?"));
    assert.ok(update.params.includes(resume));
    assert.equal(connection.queries.filter(({ sql }) => sql.includes("INSERT INTO PublicEmployeeApplicationInterests")).length, 2);
    assert.equal(connection.queries.filter(({ sql }) => sql.includes("INSERT INTO PublicEmployeeApplicationLocations")).length, 2);
    assert.equal(connection.committed, true);
    assert.equal(connection.rolledBack, false);
    assert.equal(connection.released, true);
  } finally {
    pool.getConnection = original;
  }
});

test("invalid client enquiry updates are rejected before database access", async () => {
  const original = pool.getConnection;
  let connectionRequested = false;
  pool.getConnection = async () => {
    connectionRequested = true;
    throw new Error("Database should not be requested for invalid input.");
  };
  try {
    const res = response();
    await controller.updateClientEnquiry({ params: { enquiryId: "enquiry-id" }, body: {} }, res, error => { throw error; });

    assert.equal(res.statusCode, 400);
    assert.equal(connectionRequested, false);
  } finally {
    pool.getConnection = original;
  }
});
