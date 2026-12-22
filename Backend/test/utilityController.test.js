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
