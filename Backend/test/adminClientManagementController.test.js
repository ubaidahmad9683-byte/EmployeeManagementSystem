const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const controller = require("../controllers/adminClientManagementController");

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

const clientBody = {
  CompanyName: "Example Company",
  ContactPersonName: "Alex Example",
  MobileNumber: "+919876543210",
  Email: "alex@example.test",
  CompanyAddress: "100 Example Street",
  PresentAddress: "200 Example Avenue",
  CountryId: "country-1",
  StateId: "state-1",
  DistrictId: "district-1",
  BusinessCategory: "IT Services",
};

test("admin client creation stores full address details and responds with the new client", async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  let insertedClient;
  let committed = false;
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() { assert.fail("unexpected rollback"); },
    release() {},
    async execute(sql, params) {
      if (/FROM Countries AS c/.test(sql)) return [[{ Id: "district-1" }]];
      if (/SELECT Id FROM Clients WHERE LOWER/.test(sql)) return [[]];
      if (/INSERT INTO Clients/.test(sql)) {
        insertedClient = { sql, params };
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected transaction query: ${sql}`);
    },
  };
  pool.getConnection = async () => connection;
  pool.execute = async (sql, params) => {
    if (/WHERE c\.Id = \?/.test(sql)) {
      assert.equal(params[0], insertedClient.params[0]);
      return [[{
        id: params[0],
        clientCode: "CL-TEST",
        userId: null,
        companyName: "Example Company",
        presentAddress: "200 Example Avenue",
        countryId: "country-1",
        stateId: "state-1",
        districtId: "district-1",
        documents: [],
      }]];
    }
    if (/FROM ClientDocuments AS cd/.test(sql)) return [[]];
    assert.fail(`Unexpected post-create query: ${sql}`);
  };
  try {
    const res = response();
    await controller.create({ body: clientBody, files: {}, user: { sub: "admin-id" } }, res, error => { throw error; });
    assert.equal(res.statusCode, 201);
    assert.equal(committed, true);
    assert.match(insertedClient.sql, /PresentAddress, CountryId, StateId, DistrictId/);
    assert.equal(insertedClient.params[0], res.body.client.id);
    assert.equal(insertedClient.params[6], "100 Example Street");
    assert.equal(insertedClient.params[7], "200 Example Avenue");
    assert.equal(res.body.client.userId, null);
    assert.equal(res.body.client.countryId, "country-1");
    assert.deepEqual(res.body.client.documents, []);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
});

test("admin client creation rejects an invalid country-state-district selection", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async rollback() {},
    release() {},
    async execute(sql) {
      if (/FROM Countries AS c/.test(sql)) return [[]];
      assert.fail(`Unexpected query: ${sql}`);
    },
  });
  try {
    const res = response();
    await controller.create({ body: clientBody, files: {} }, res, error => { throw error; });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.title, /district does not belong/);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("admin client creation rejects documents with unsupported media types", async () => {
  const originalGetConnection = pool.getConnection;
  pool.getConnection = async () => {
    assert.fail("invalid documents must be rejected before opening a database transaction");
  };
  try {
    const res = response();
    await controller.create({
      body: clientBody,
      files: { panCard: [{ originalname: "identity.txt", mimetype: "text/plain", size: 12 }] },
    }, res, error => { throw error; });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.title, /Only PDF, JPEG, and PNG/);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});
