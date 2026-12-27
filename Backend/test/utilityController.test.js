const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const utility = require("../controllers/utilityController");

test("admin report returns live counters expected by the dashboard", async () => {
  const originalQuery = pool.query;
  pool.query = async (sql) => {
    assert.match(sql, /FROM `JobApplications`/);
    assert.match(sql, /FROM `PerformanceSheets`/);
    return [[{
      clients: "8",
      employees: "14",
      publishedJobs: "2",
      jobApplications: "3",
      activeAssignments: "1",
      invoices: "1",
      invoicedTotal: "4500.00",
      recordedPayments: "1000.00",
      safetySlips: "1",
      performanceSheets: "2",
      referrals: "0",
      manpowerRequirements: "4",
      billingRecords: "2",
    }]];
  };
  try {
    let body;
    await utility.report({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.equal(body.publishedJobs, 2);
    assert.equal(body.jobApplications, 3);
    assert.equal(body.invoicedTotal, 4500);
    assert.equal(body.recordedPayments, 1000);
    assert.equal(body.performanceSheets, 2);
  } finally {
    pool.query = originalQuery;
  }
});

test("report details only queries a supported metric and returns its rows", async () => {
  const originalExecute = pool.execute;
  pool.execute = async (sql) => {
    assert.match(sql, /FROM `EmployeeAssignments`/);
    assert.match(sql, /WHERE ea\.Status = 'Active'/);
    return [[{ record: "Employee", details: "Role", status: "Active" }]];
  };
  try {
    let body;
    await utility.reportDetails(
      { params: { metricId: "activeAssignments" } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.deepEqual(body, [{ record: "Employee", details: "Role", status: "Active" }]);
  } finally {
    pool.execute = originalExecute;
  }
});

test("report details rejects unknown metric identifiers", async () => {
  let statusCode;
  let body;
  await utility.reportDetails(
    { params: { metricId: "unknown; DROP TABLE Clients" } },
    {
      status(value) { statusCode = value; return this; },
      json(value) { body = value; },
    },
    (error) => { throw error; },
  );
  assert.equal(statusCode, 404);
  assert.deepEqual(body, { error: "Report metric not found." });
});

test("billing dashboard returns numeric live totals and outstanding balances", async () => {
  const originalQuery = pool.query;
  let callCount = 0;
  pool.query = async (sql) => {
    callCount += 1;
    if (callCount === 1) {
      assert.match(sql, /AS partiallyPaidInvoices/);
      return [[{
        draftBillings: "0",
        awaitingApproval: "0",
        approvedBillings: "1",
        issuedInvoices: "1",
        overdueInvoices: "0",
        paidInvoices: "0",
        partiallyPaidInvoices: "1",
        pendingInvoices: "0",
        sellerStateCode: "MH",
      }]];
    }
    assert.match(sql, /FROM `Payments`/);
    return [[{ currencyCode: "INR", amount: "3500.00" }]];
  };
  try {
    let body;
    await utility.billingDashboard({}, { json(value) { body = value; } }, (error) => { throw error; });
    assert.equal(body.issuedInvoices, 1);
    assert.equal(body.partiallyPaidInvoices, 1);
    assert.equal(body.outstandingByCurrency.INR, 3500);
    assert.equal(body.sellerStateCode, "MH");
  } finally {
    pool.query = originalQuery;
  }
});

test("status updater accepts the safety-slip approval column", async () => {
  const originalExecute = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /UPDATE `SafetySlips` SET `ApprovalStatus`=\?/);
    assert.deepEqual(params, ["Approved", "slip-id"]);
    return [{ affectedRows: 1 }];
  };
  try {
    let body;
    await utility.statusUpdate("SafetySlips", "Id", "ApprovalStatus")(
      { params: { safetySlipId: "slip-id" }, body: { status: "Approved" } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.deepEqual(body, { id: "slip-id", status: "Approved" });
  } finally {
    pool.execute = originalExecute;
  }
});

test("status updater rejects unsafe SQL identifiers during route setup", () => {
  assert.throws(
    () => utility.statusUpdate("Invoices; DROP TABLE Users", "Id"),
    /Invalid status update configuration/,
  );
});

test("revenue trend supports an explicit year and sums recorded payments", async () => {
  const originalQuery = pool.query;
  pool.query = async (sql, params) => {
    assert.match(sql, /YEAR\(COALESCE\(i\.InvoiceDate, i\.CreatedAt\)\) = \?/);
    assert.match(sql, /YEAR\(COALESCE\(p\.PaymentDate, p\.CreatedAt\)\) = \?/);
    assert.match(sql, /SUM\(p\.Amount\)/);
    assert.deepEqual(params, [2026, 2026]);
    return [[{
      year: "2026",
      month: "12",
      currencyCode: "INR",
      invoicedTotal: "4500.00",
      paymentsReceived: "1000.00",
    }]];
  };
  try {
    let body;
    await utility.revenueTrend(
      { query: { year: "2026" } },
      { json(value) { body = value; } },
      (error) => { throw error; },
    );
    assert.deepEqual(body, [{
      year: 2026,
      month: 12,
      currencyCode: "INR",
      invoicedTotal: 4500,
      paymentsReceived: 1000,
    }]);
  } finally {
    pool.query = originalQuery;
  }
});

test("outstanding report returns paginated balances with overdue status", async () => {
  const originalQuery = pool.query;
  let callCount = 0;
  pool.query = async (sql, params) => {
    callCount += 1;
    assert.match(sql, /GREATEST\(i\.TotalAmount - COALESCE\(p\.PaidAmount, 0\), 0\) > 0/);
    if (callCount === 1) return [[{ total: "1" }]];
    assert.match(sql, /LIMIT \? OFFSET \?/);
    assert.deepEqual(params, [10, 0]);
    return [[{
      invoiceId: "invoice-id",
      invoiceNumber: "INV-001",
      clientId: "client-id",
      clientName: "Acme",
      dueDate: "2020-01-01",
      currencyCode: "INR",
      invoiceAmount: "1250.00",
      paidAmount: "250.00",
      balanceAmount: "1000.00",
      invoiceStatus: "Partially Paid",
    }]];
  };
  try {
    let body;
    await utility.outstanding({ query: { page: "1", pageSize: "10" } }, { json(value) { body = value; } }, (error) => { throw error; });
    assert.equal(body.totalCount, 1);
    assert.equal(body.items[0].balanceAmount, 1000);
    assert.equal(body.items[0].status, "Overdue");
  } finally {
    pool.query = originalQuery;
  }
});

test("payment receipt returns a PDF for the requested payment and invoice", async () => {
  const originalExecute = pool.execute;
  pool.execute = async (sql, params) => {
    assert.match(sql, /p\.Id = \? AND p\.InvoiceId = \?/);
    assert.deepEqual(params, ["payment-id", "invoice-id"]);
    return [[{
      PaymentId: "payment-id",
      Amount: "1000.00",
      PaymentDate: "2026-12-24",
      Method: "UPI",
      ReferenceNumber: "UPI-123",
      Notes: "Part payment",
      InvoiceNumber: "INV-001",
      CurrencyCode: "INR",
      InvoiceTotal: "4500.00",
      DueDate: "2027-01-15",
      ClientName: "Acme",
    }]];
  };
  try {
    const headers = {};
    let file;
    await utility.paymentReceipt(
      { params: { invoiceId: "invoice-id", paymentId: "payment-id" } },
      {
        setHeader(name, value) { headers[name] = value; },
        send(value) { file = value; },
      },
      (error) => { throw error; },
    );
    assert.equal(headers["Content-Type"], "application/pdf");
    assert.match(headers["Content-Disposition"], /INV-001-receipt-payment-id\.pdf/);
    assert.match(file.toString("utf8"), /%PDF-1\.4/);
  } finally {
    pool.execute = originalExecute;
  }
});
