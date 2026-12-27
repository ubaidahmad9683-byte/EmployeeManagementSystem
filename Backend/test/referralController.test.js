const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const referrals = require("../controllers/referralController");

function response() {
  return {
    statusCode: 200,
    body: null,
    sent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
    send() {
      this.sent = true;
      return this;
    },
  };
}

function validReferral(overrides = {}) {
  return {
    candidateFullName: "Taylor Candidate",
    candidateEmail: "taylor@example.test",
    mobileNumber: "+91 98765 43210",
    alternativeMobileNumber: "",
    gender: "Other",
    dateOfBirth: "1995-04-12",
    currentLocation: "Pune",
    preferredLocation: "Mumbai",
    highestQualification: "Bachelor's degree",
    totalExperience: "5 years",
    relevantExperience: "3 years",
    currentCompany: "Example Ltd.",
    currentCTC: "8 LPA",
    expectedCTC: "10 LPA",
    noticePeriod: "30 days",
    skills: "Operations",
    designationAppliedFor: "Manager",
    jobPosition: "Operations Manager",
    additionalComments: "Experienced candidate",
    ...overrides,
  };
}

function mockConnection(execute, state = {}) {
  return {
    beginTransaction: async () => {},
    commit: async () => { state.committed = true; },
    rollback: async () => { state.rolledBack = true; },
    release: () => { state.released = true; },
    execute,
  };
}

test("referral update validates input before opening a transaction", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => {
    throw new Error("Invalid referral data must not reach the database.");
  };
  try {
    const res = response();
    await referrals.update(
      { params: { referralId: "referral-id" }, body: validReferral({ dateOfBirth: "31-04-1995" }) },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /valid date of birth/i);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral update writes only submitted referral profile fields transactionally", async () => {
  const originalGetConnection = pool.getConnection;
  const state = {};
  const queries = [];
  pool.getConnection = async () => mockConnection(async (sql, params = []) => {
    queries.push({ sql, params });
    if (/SELECT Status AS status FROM Referrals/.test(sql)) return [[{ status: "Submitted" }]];
    if (/FROM ReferralRewards/.test(sql)) return [[]];
    if (/UPDATE Referrals/.test(sql)) return [{ affectedRows: 1 }];
    throw new Error(`Unexpected query: ${sql}`);
  }, state);
  try {
    const res = response();
    await referrals.update(
      { params: { referralId: "referral-id" }, body: validReferral() },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { id: "referral-id", status: "Submitted" });
    assert.equal(state.committed, true);
    assert.equal(state.rolledBack, undefined);
    assert.equal(state.released, true);
    assert.equal(queries.length, 3);
    assert.match(queries[0].sql, /FOR UPDATE/);
    assert.match(queries[2].sql, /WHERE Id = \? AND Status = 'Submitted'/);
    assert.equal(queries[2].params[0], "Taylor Candidate");
    assert.equal(queries[2].params.at(-1), "referral-id");
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral update refuses records already reviewed", async () => {
  const originalGetConnection = pool.getConnection;
  let updateAttempted = false;
  pool.getConnection = async () => mockConnection(async sql => {
    if (/SELECT Status AS status FROM Referrals/.test(sql)) return [[{ status: "Approved" }]];
    updateAttempted = true;
    throw new Error("Reviewed referrals must not be updated.");
  });
  try {
    const res = response();
    await referrals.update(
      { params: { referralId: "referral-id" }, body: validReferral() },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /submitted referrals/i);
    assert.equal(updateAttempted, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral update refuses records linked to a reward", async () => {
  const originalGetConnection = pool.getConnection;
  let updateAttempted = false;
  pool.getConnection = async () => mockConnection(async sql => {
    if (/SELECT Status AS status FROM Referrals/.test(sql)) return [[{ status: "Submitted" }]];
    if (/FROM ReferralRewards/.test(sql)) return [[{ Id: "reward-id" }]];
    updateAttempted = true;
    throw new Error("Reward-linked referrals must not be updated.");
  });
  try {
    const res = response();
    await referrals.update(
      { params: { referralId: "referral-id" }, body: validReferral() },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /linked to a reward/i);
    assert.equal(updateAttempted, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral delete preserves reviewed referrals and referrals linked to rewards", async () => {
  const originalGetConnection = pool.getConnection;
  const originalResults = [
    [[{ status: "Submitted" }]],
    [[{ Id: "reward-id" }]],
  ];
  let deleteAttempted = false;
  pool.getConnection = async () => mockConnection(async sql => {
    if (/SELECT Status AS status FROM Referrals/.test(sql)) return originalResults.shift();
    if (/FROM ReferralRewards/.test(sql)) return originalResults.shift();
    deleteAttempted = true;
    throw new Error("Referrals with rewards must not be deleted.");
  });
  try {
    const res = response();
    await referrals.remove(
      { params: { referralId: "referral-id" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /linked to a reward/i);
    assert.equal(deleteAttempted, false);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("referral delete removes an unreviewed referral without a reward", async () => {
  const originalGetConnection = pool.getConnection;
  const state = {};
  pool.getConnection = async () => mockConnection(async sql => {
    if (/SELECT Status AS status FROM Referrals/.test(sql)) return [[{ status: "Submitted" }]];
    if (/FROM ReferralRewards/.test(sql)) return [[]];
    if (/DELETE FROM Referrals/.test(sql)) return [{ affectedRows: 1 }];
    throw new Error(`Unexpected query: ${sql}`);
  }, state);
  try {
    const res = response();
    await referrals.remove(
      { params: { referralId: "referral-id" } },
      res,
      error => { throw error; },
    );
    assert.equal(res.statusCode, 204);
    assert.equal(res.sent, true);
    assert.equal(state.committed, true);
    assert.equal(state.rolledBack, undefined);
    assert.equal(state.released, true);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});
