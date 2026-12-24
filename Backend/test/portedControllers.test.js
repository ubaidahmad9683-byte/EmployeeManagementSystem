const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const c = require("../controllers/portedController");

test("roles list uses mysql execute and returns rows", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /FROM `AspNetRoles`/);
    return [[{ Id: "1", Name: "Admin" }]];
  };
  try {
    let body;
    await c.list("AspNetRoles")({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body, [{ id: "1", name: "Admin" }]);
  } finally {
    pool.execute = original;
  }
});

test("public submission locations returns distinct location names", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /SELECT DISTINCT Location AS location/);
    assert.match(sql, /FROM `ClientEnquiries`/);
    assert.match(sql, /ORDER BY Location/);
    return [[{ location: "India" }, { location: "Mumbai" }]];
  };
  try {
    let body;
    await c.listClientEnquiryLocations(
      {},
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.deepEqual(body, ["India", "Mumbai"]);
  } finally {
    pool.execute = original;
  }
});

test("safety slip list maps joined MySQL rows to the UI contract", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /s\.ApprovalStatus AS status/);
    assert.match(sql, /LEFT JOIN `PostRecords`/);
    assert.match(sql, /LEFT JOIN `Clients`/);
    return [[{
      id: "slip-id",
      employeeId: null,
      attachmentId: null,
      documentAvailable: 0,
      slipNumber: "SS-1",
      documentDate: "2026-12-23",
      status: "Pending",
      createdAt: "2026-12-23T00:00:00.000Z",
      createdByEmail: "test-admin@example.test",
      clientId: "client-id",
      title: "Safety post",
      details: null,
      clientName: "Client",
    }]];
  };
  try {
    let body;
    await c.listSafetySlips({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.equal(body[0].status, "Pending");
    assert.equal(body[0].slipNumber, "SS-1");
    assert.equal(body[0].clientName, "Client");
    assert.equal(body[0].documentAvailable, 0);
  } finally {
    pool.execute = original;
  }
});

test("current permissions returns the granted key list expected by the frontend", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /SELECT p\.`Key`, rp\.`Grant`/);
    assert.deepEqual(params, ["admin-user"]);
    return [[
      { Key: "SafetySlip.Create", Grant: "Yes" },
      { Key: "SafetySlip.Read", Grant: "Yes" },
      { Key: "SafetySlip.Read", Grant: "Yes" },
      { Key: "SafetySlip.Delete", Grant: "No" },
    ]];
  };
  try {
    let body;
    await c.currentPermissions(
      { user: { sub: "admin-user" } },
      { json(value) { body = value; } },
      error => { throw error; },
    );
    assert.deepEqual(body, {
      permissions: ["SafetySlip.Create", "SafetySlip.Read"],
    });
  } finally {
    pool.execute = original;
  }
});

test("performance sheet list includes camel-case employee and detail data", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql) => {
    callCount += 1;
    if (callCount === 1) {
      assert.match(sql, /e\.FullName AS employeeName/);
      return [[{
        id: "sheet-id",
        employeeId: "employee-id",
        employeeName: "Test Employee",
        clientId: null,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
        status: "Draft",
        managerComments: null,
      }]];
    }
    assert.match(sql, /FROM `PerformanceDetails`/);
    return [[{
      performanceSheetId: "sheet-id",
      parameterName: "Attendance",
      rating: "4.50",
      comments: null,
    }]];
  };
  try {
    let body;
    await c.listPerformanceSheets({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body[0].details, [{
      parameterName: "Attendance",
      rating: 4.5,
      comments: null,
    }]);
  } finally {
    pool.execute = original;
  }
});

test("referral list maps reward fields into the expected nested contract", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /LEFT JOIN `ReferralRewards`/);
    return [[{
      id: "referral-id",
      referrerEmail: "test-admin@example.test",
      category: "Client",
      referredName: "New Client",
      referredContact: null,
      details: null,
      status: "Approved",
      submittedAt: "2026-12-23T00:00:00.000Z",
      reviewedAt: null,
      rewardId: "reward-id",
      rewardAmount: "125.00",
      rewardCurrencyCode: "INR",
      rewardStatus: "Approved",
      rewardApprovedAt: null,
      rewardPaidAt: null,
      rewardPaymentReference: null,
    }]];
  };
  try {
    let body;
    await c.listReferrals({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.deepEqual(body[0].reward, {
      id: "reward-id",
      amount: 125,
      currencyCode: "INR",
      status: "Approved",
      approvedAt: null,
      paidAt: null,
      paymentReference: null,
    });

  } finally {
    pool.execute = original;
  }
});

test("invoice list applies client and date filters and returns payment balances", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql, params) => {
    callCount += 1;
    assert.match(sql, /i\.ClientId = \?/);
    assert.match(sql, /DATE\(i\.InvoiceDate\) >= \?/);
    assert.match(sql, /DATE\(i\.InvoiceDate\) <= \?/);
    if (callCount === 1) {
      assert.match(sql, /c\.CompanyName LIKE \?/);
      assert.deepEqual(params, [
        "%Acme%", "%Acme%", "Sent", "client-id", "2026-01-01", "2026-12-31",
      ]);
      return [[{ total: "1" }]];
    }
    assert.match(sql, /p\.PaidAmount/);
    assert.match(sql, /ORDER BY i\.TotalAmount DESC/);
    assert.deepEqual(params.slice(-2), [10, 0]);
    return [[{
      Id: "invoice-id",
      InvoiceNumber: "INV-001",
      ClientId: "client-id",
      ClientName: "Acme",
      BillingRecordId: "billing-id",
      BillingNumber: "BILL-001",
      InvoiceDate: "2026-06-01",
      DueDate: "2026-06-15",
      CurrencyCode: "INR",
      TotalAmount: "1250.00",
      PaidAmount: "250.00",
      Status: "Sent",
    }]];
  };
  try {
    let body;
    await c.listInvoices(
      { query: {
        search: "Acme", status: "Sent", clientId: "client-id",
        fromDate: "2026-01-01", toDate: "2026-12-31",
        sortBy: "amount-high", page: "1", pageSize: "10",
      } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.totalCount, 1);
    assert.equal(body.items[0].balanceAmount, 1000);
    assert.equal(body.items[0].billingNumber, "BILL-001");
  } finally {
    pool.execute = original;
  }
});

test("invoice list rejects invalid and reversed date filters", async () => {
  let statusCode = 0;
  let body;
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; },
  };
  await c.listInvoices({ query: { fromDate: "2026-02-30" } }, res, (error) => { throw error; });
  assert.equal(statusCode, 400);
  assert.match(body.error, /YYYY-MM-DD/);

  await c.listInvoices(
    { query: { fromDate: "2026-12-31", toDate: "2026-01-01" } },
    res,
    (error) => { throw error; },
  );
  assert.equal(statusCode, 400);
  assert.match(body.error, /later than to date/);
});

test("client applications expose the clientId expected by approval actions", async () => {
  const original = pool.execute;
  pool.execute = async (sql) => {
    if (sql.includes("COUNT(*)")) return [[{ total: 1 }]];
    assert.match(sql, /FROM `Clients`/);
    return [[{
      Id: "client-id",
      ClientCode: "CL-1",
      CompanyName: "Example Company",
      ContactPersonName: "Alex Example",
      MobileNumber: "1234567890",
      Email: "alex@example.test",
      CompanyAddress: "Mumbai",
      GstNumber: null,
      BusinessCategory: "Healthcare",
      RegistrationStatus: "Submitted",
      CreatedAt: "2026-12-23T00:00:00.000Z",
      AssignedReviewerUserId: null,
    }]];
  };
  try {
    let body;
    await c.listApplications(
      { query: {} },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.items[0].clientId, "client-id");
    assert.equal(body.items[0].registeredAt, "2026-12-23T00:00:00.000Z");
  } finally {
    pool.execute = original;
  }
});

test("client application details return the dialog contract and linked documents", async () => {
  const original = pool.execute;
  let callCount = 0;
  pool.execute = async (sql, params) => {
    callCount += 1;
    assert.deepEqual(params, ["client-id"]);
    if (callCount === 1) {
      assert.match(sql, /c\.Id AS clientId/);
      assert.match(sql, /AS assignedReviewerName/);
      return [[{
        clientId: "client-id",
        clientCode: "CL-1",
        companyName: "Example Company",
        registrationStatus: "Submitted",
      }]];
    }
    assert.match(sql, /FROM `ClientDocuments` AS cd/);
    assert.match(sql, /fa\.OriginalFileName AS fileName/);
    return [[{
      attachmentId: "attachment-id",
      fileName: "registration.pdf",
      verificationStatus: "Pending",
    }]];
  };
  try {
    let body;
    await c.getClientApplication(
      { params: { clientId: "client-id" } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(body.clientId, "client-id");
    assert.equal(body.documents[0].attachmentId, "attachment-id");
  } finally {
    pool.execute = original;
  }
});

test("generic insert parameterizes fields", async () => {
  const original = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /INSERT INTO `AspNetRoles`/);
    assert.deepEqual(params, ["Auditor", "auditor"]);
    return [{ insertId: 7 }];
  };
  try {
    let statusCode;
    let body;
    await c.insert("AspNetRoles")(
      { body: { Name: "Auditor", NormalizedName: "auditor" } },
      { status(code) { statusCode = code; return this; }, json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.equal(statusCode, 201);
    assert.equal(body.id, 7);
  } finally {
    pool.execute = original;
  }
});
