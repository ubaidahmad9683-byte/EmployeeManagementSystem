const fs = require("fs");
const path = require("path");
const pool = require("../config/database");

const uploadRoot = process.env.UPLOAD_ROOT || "C:\\ERP\\Uploads";
const reportDetailQueries = {
  clients: `SELECT CompanyName AS record, ClientCode AS details,
                   RegistrationStatus AS status, CreatedAt AS date
            FROM \`Clients\` ORDER BY CreatedAt DESC LIMIT 1000`,
  employees: `SELECT FullName AS record,
                     CONCAT_WS(' | ', EmployeeCode, RegistrationStatus) AS details,
                     EmploymentStatus AS status, CreatedAt AS date
              FROM \`Employees\` ORDER BY CreatedAt DESC LIMIT 1000`,
  publishedJobs: `SELECT JobTitle AS record,
                         CONCAT('Location: ', Location, ' | Vacancies: ', VacancyCount) AS details,
                         Status AS status, PublishedAt AS date
                  FROM \`JobPosts\` WHERE Status = 'Published'
                  ORDER BY PublishedAt DESC LIMIT 1000`,
  jobApplications: `SELECT jp.JobTitle AS record, e.FullName AS details,
                           ja.Status AS status, ja.AppliedAt AS date
                    FROM \`JobApplications\` AS ja
                    INNER JOIN \`JobPosts\` AS jp ON jp.Id = ja.JobPostId
                    INNER JOIN \`Employees\` AS e ON e.Id = ja.EmployeeId
                    ORDER BY ja.AppliedAt DESC LIMIT 1000`,
  activeAssignments: `SELECT e.FullName AS record,
                             CONCAT_WS(' | ', mr.JobRole, e.EmployeeCode) AS details,
                             ea.Status AS status, ea.StartDate AS date
                      FROM \`EmployeeAssignments\` AS ea
                      INNER JOIN \`Employees\` AS e ON e.Id = ea.EmployeeId
                      INNER JOIN \`ManpowerRequirements\` AS mr ON mr.Id = ea.ManpowerRequirementId
                      WHERE ea.Status = 'Active'
                      ORDER BY ea.StartDate DESC LIMIT 1000`,
  invoices: `SELECT i.InvoiceNumber AS record, c.CompanyName AS details,
                    i.Status AS status, i.InvoiceDate AS date,
                    i.TotalAmount AS amount, i.CurrencyCode AS currency
             FROM \`Invoices\` AS i
             LEFT JOIN \`Clients\` AS c ON c.Id = i.ClientId
             ORDER BY i.InvoiceDate DESC LIMIT 1000`,
  invoicedTotal: `SELECT i.InvoiceNumber AS record, c.CompanyName AS details,
                         i.Status AS status, i.InvoiceDate AS date,
                         i.TotalAmount AS amount, i.CurrencyCode AS currency
                  FROM \`Invoices\` AS i
                  LEFT JOIN \`Clients\` AS c ON c.Id = i.ClientId
                  ORDER BY i.InvoiceDate DESC LIMIT 1000`,
  recordedPayments: `SELECT i.InvoiceNumber AS record,
                            CONCAT_WS(' | ', c.CompanyName, p.Method) AS details,
                            'Recorded' AS status, p.PaymentDate AS date,
                            p.Amount AS amount, i.CurrencyCode AS currency
                     FROM \`Payments\` AS p
                     INNER JOIN \`Invoices\` AS i ON i.Id = p.InvoiceId
                     LEFT JOIN \`Clients\` AS c ON c.Id = i.ClientId
                     ORDER BY p.PaymentDate DESC LIMIT 1000`,
  safetySlips: `SELECT s.SlipNumber AS record,
                       CONCAT_WS(' | ', c.CompanyName, pr.Title) AS details,
                       s.ApprovalStatus AS status, s.DocumentDate AS date
                FROM \`SafetySlips\` AS s
                LEFT JOIN \`PostRecords\` AS pr ON pr.Id = s.PostRecordId
                LEFT JOIN \`Clients\` AS c ON c.Id = pr.ClientId
                ORDER BY s.CreatedAt DESC LIMIT 1000`,
  performanceSheets: `SELECT e.FullName AS record,
                             CONCAT(DATE_FORMAT(ps.PeriodStart, '%Y-%m-%d'), ' to ',
                                    DATE_FORMAT(ps.PeriodEnd, '%Y-%m-%d')) AS details,
                             ps.Status AS status, ps.PeriodStart AS date
                      FROM \`PerformanceSheets\` AS ps
                      INNER JOIN \`Employees\` AS e ON e.Id = ps.EmployeeId
                      ORDER BY ps.CreatedAt DESC LIMIT 1000`,
  referrals: `SELECT ReferredName AS record, Category AS details,
                     Status AS status, SubmittedAt AS date
              FROM \`Referrals\` ORDER BY SubmittedAt DESC LIMIT 1000`,
  manpowerRequirements: `SELECT mr.JobRole AS record,
                                CONCAT_WS(' | ', c.CompanyName,
                                          CONCAT('Required: ', mr.RequiredCount),
                                          mr.WorkLocation) AS details,
                                mr.Status AS status, mr.SubmittedAt AS date
                         FROM \`ManpowerRequirements\` AS mr
                         LEFT JOIN \`Clients\` AS c ON c.Id = mr.ClientId
                         ORDER BY mr.SubmittedAt DESC LIMIT 1000`,
  billingRecords: `SELECT b.BillingNumber AS record,
                          CONCAT_WS(' | ', c.CompanyName,
                                    CONCAT(DATE_FORMAT(b.PeriodStart, '%Y-%m-%d'), ' to ',
                                           DATE_FORMAT(b.PeriodEnd, '%Y-%m-%d'))) AS details,
                          b.Status AS status, b.BillingDate AS date,
                          b.GrandTotal AS amount, b.CurrencyCode AS currency
                   FROM \`BillingRecords\` AS b
                   LEFT JOIN \`Clients\` AS c ON c.Id = b.ClientId
                   ORDER BY b.BillingDate DESC LIMIT 1000`,
};

function escapeCsv(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function pdfBuffer(title, lines) {
  const safeLines = [title, ...lines].map((line) => String(line).replace(/[^\x20-\x7E]/g, " ").slice(0, 180));
  const stream = `BT\n/F1 12 Tf\n72 760 Td\n${safeLines.map((line, index) => `${index ? "0 -18 Td\n" : ""}(${line.replace(/([\\()])/g, "\\$1")}) Tj`).join("\n")}\nET`;
  const objectBodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objectBodies.length; i++) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${objectBodies[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  let xref = `xref\n0 ${objectBodies.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objectBodies.length; i++) xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += xref + `trailer\n<< /Size ${objectBodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

async function report(req, res, next) {
  try {
    const [tables] = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM \`Clients\`) AS clients,
         (SELECT COUNT(*) FROM \`Employees\`) AS employees,
         (SELECT COUNT(*) FROM \`JobPosts\` WHERE \`Status\` = 'Published') AS publishedJobs,
         (SELECT COUNT(*) FROM \`JobApplications\`) AS jobApplications,
         (SELECT COUNT(*) FROM \`EmployeeAssignments\` WHERE \`Status\` = 'Active') AS activeAssignments,
         (SELECT COUNT(*) FROM \`Invoices\`) AS invoices,
         (SELECT COALESCE(SUM(\`TotalAmount\`), 0) FROM \`Invoices\`) AS invoicedTotal,
         (SELECT COALESCE(SUM(\`Amount\`), 0) FROM \`Payments\`) AS recordedPayments,
         (SELECT COUNT(*) FROM \`SafetySlips\`) AS safetySlips,
         (SELECT COUNT(*) FROM \`PerformanceSheets\`) AS performanceSheets,
         (SELECT COUNT(*) FROM \`Referrals\`) AS referrals,
         (SELECT COUNT(*) FROM \`ManpowerRequirements\`) AS manpowerRequirements,
         (SELECT COUNT(*) FROM \`BillingRecords\`) AS billingRecords`,
    );
    const row = tables[0] || {};
    res.json({
      invoices: Number(row.invoices || 0),
      employees: Number(row.employees || 0),
      clients: Number(row.clients || 0),
      invoicedTotal: Number(row.invoicedTotal || 0),
      publishedJobs: Number(row.publishedJobs || 0),
      jobApplications: Number(row.jobApplications || 0),
      activeAssignments: Number(row.activeAssignments || 0),
      recordedPayments: Number(row.recordedPayments || 0),
      safetySlips: Number(row.safetySlips || 0),
      performanceSheets: Number(row.performanceSheets || 0),
      referrals: Number(row.referrals || 0),
      manpowerRequirements: Number(row.manpowerRequirements || 0),
      billingRecords: Number(row.billingRecords || 0),
    });
  } catch (error) { next(error); }
}

async function reportDetails(req, res, next) {
  const query = Object.prototype.hasOwnProperty.call(reportDetailQueries, req.params.metricId)
    ? reportDetailQueries[req.params.metricId]
    : null;
  if (!query) return res.status(404).json({ error: "Report metric not found." });
  try {
    const [rows] = await pool.execute(query);
    res.json(rows);
  } catch (error) {
    next(error);
  }
}

async function billingDashboard(req, res, next) {
  try {
    const [[row]] = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM \`BillingRecords\` WHERE \`Status\` = 'Draft') AS draftBillings,
         (SELECT COUNT(*) FROM \`BillingRecords\` WHERE \`Status\` IN ('Submitted', 'Pending', 'Awaiting Approval')) AS awaitingApproval,
         (SELECT COUNT(*) FROM \`BillingRecords\` WHERE \`Status\` = 'Approved') AS approvedBillings,
         (SELECT COUNT(*) FROM \`Invoices\`) AS issuedInvoices,
         (SELECT COUNT(*) FROM \`Invoices\`
           WHERE \`Status\` NOT IN ('Paid', 'Partially Paid') AND \`DueDate\` < UTC_DATE()) AS overdueInvoices,
         (SELECT COUNT(*) FROM \`Invoices\` WHERE \`Status\` = 'Paid') AS paidInvoices,
         (SELECT COUNT(*) FROM \`Invoices\` WHERE \`Status\` = 'Partially Paid') AS partiallyPaidInvoices,
         (SELECT COUNT(*) FROM \`Invoices\`
           WHERE \`Status\` NOT IN ('Paid', 'Partially Paid')
             AND (\`DueDate\` >= UTC_DATE() OR \`DueDate\` IS NULL)) AS pendingInvoices,
         (SELECT COALESCE(MAX(\`SellerStateCodeSnapshot\`), '')
           FROM \`Invoices\`) AS sellerStateCode`,
    );
    const [outstandingRows] = await pool.query(
      `SELECT i.\`CurrencyCode\` AS currencyCode,
              SUM(GREATEST(i.\`TotalAmount\` - COALESCE(p.\`paidAmount\`, 0), 0)) AS amount
       FROM \`Invoices\` AS i
       LEFT JOIN (
         SELECT \`InvoiceId\`, SUM(\`Amount\`) AS paidAmount
         FROM \`Payments\`
         GROUP BY \`InvoiceId\`
       ) AS p ON p.\`InvoiceId\` = i.\`Id\`
       WHERE i.\`Status\` <> 'Paid'
       GROUP BY i.\`CurrencyCode\``,
    );
    const outstandingByCurrency = Object.fromEntries(
      outstandingRows.map((item) => [item.currencyCode, Number(item.amount || 0)]),
    );
    res.json({
      draftBillings: Number(row?.draftBillings || 0),
      awaitingApproval: Number(row?.awaitingApproval || 0),
      approvedBillings: Number(row?.approvedBillings || 0),
      issuedInvoices: Number(row?.issuedInvoices || 0),
      overdueInvoices: Number(row?.overdueInvoices || 0),
      paidInvoices: Number(row?.paidInvoices || 0),
      partiallyPaidInvoices: Number(row?.partiallyPaidInvoices || 0),
      pendingInvoices: Number(row?.pendingInvoices || 0),
      outstandingByCurrency,
      sellerStateCode: String(row?.sellerStateCode || ""),
    });
  } catch (error) { next(error); }
}

async function revenueTrend(req, res, next) {
  try {
    const months = Math.min(Math.max(Number(req.query.months) || 6, 1), 24);
    const year = req.query.year === undefined ? null : Number(req.query.year);
    if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 9999)) {
      return res.status(400).json({ error: "Report year must be a four-digit year." });
    }
    const invoiceDateFilter = year === null
      ? "COALESCE(i.InvoiceDate, i.CreatedAt) >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)"
      : "YEAR(COALESCE(i.InvoiceDate, i.CreatedAt)) = ?";
    const paymentDateFilter = year === null
      ? "COALESCE(p.PaymentDate, p.CreatedAt) >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)"
      : "YEAR(COALESCE(p.PaymentDate, p.CreatedAt)) = ?";
    const reportParams = year === null ? [months, months] : [year, year];
    const [rows] = await pool.query(
      `SELECT activity.year, activity.month, activity.currencyCode,
              SUM(activity.invoicedTotal) AS invoicedTotal,
              SUM(activity.paymentsReceived) AS paymentsReceived
       FROM (
         SELECT YEAR(COALESCE(i.InvoiceDate, i.CreatedAt)) AS year,
                MONTH(COALESCE(i.InvoiceDate, i.CreatedAt)) AS month,
                i.CurrencyCode AS currencyCode,
                SUM(i.TotalAmount) AS invoicedTotal,
                0 AS paymentsReceived
         FROM Invoices AS i
         WHERE ${invoiceDateFilter} AND i.Status NOT IN ('Draft', 'Cancelled')
         GROUP BY YEAR(COALESCE(i.InvoiceDate, i.CreatedAt)),
                  MONTH(COALESCE(i.InvoiceDate, i.CreatedAt)),
                  i.CurrencyCode
         UNION ALL
         SELECT YEAR(COALESCE(p.PaymentDate, p.CreatedAt)) AS year,
                MONTH(COALESCE(p.PaymentDate, p.CreatedAt)) AS month,
                i.CurrencyCode AS currencyCode,
                0 AS invoicedTotal,
                SUM(p.Amount) AS paymentsReceived
         FROM Payments AS p
         INNER JOIN Invoices AS i ON i.Id = p.InvoiceId
         WHERE ${paymentDateFilter} AND i.Status NOT IN ('Draft', 'Cancelled')
         GROUP BY YEAR(COALESCE(p.PaymentDate, p.CreatedAt)),
                  MONTH(COALESCE(p.PaymentDate, p.CreatedAt)),
                  i.CurrencyCode
       ) AS activity
       GROUP BY activity.year, activity.month, activity.currencyCode
       ORDER BY year, month, currencyCode`,
      reportParams,
    );
    res.json(rows.map((row) => ({
      year: Number(row.year),
      month: Number(row.month),
      currencyCode: String(row.currencyCode || ""),
      invoicedTotal: Number(row.invoicedTotal || 0),
      paymentsReceived: Number(row.paymentsReceived || 0),
    })));
  } catch (error) { next(error); }
}

async function exportReport(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM Invoices LIMIT 10000");
    const columns = rows.length ? Object.keys(rows[0]) : ["InvoiceNumber", "Status", "TotalAmount"];
    const csv = [columns.map(escapeCsv).join(","), ...rows.map((row) => columns.map((column) => escapeCsv(row[column])).join(","))].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"erp-report.csv\"");
    res.send(csv);
  } catch (error) { next(error); }
}

async function outstanding(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || "").trim();
    const searchCondition = search ? " AND (i.InvoiceNumber LIKE ? OR c.CompanyName LIKE ?)" : "";
    const searchParams = search ? [`%${search}%`, `%${search}%`] : [];
    const paymentJoin = `LEFT JOIN (
      SELECT InvoiceId, SUM(Amount) AS PaidAmount
      FROM Payments
      GROUP BY InvoiceId
    ) AS p ON p.InvoiceId = i.Id`;
    const baseCondition = "i.Status NOT IN ('Draft', 'Cancelled', 'Paid') AND GREATEST(i.TotalAmount - COALESCE(p.PaidAmount, 0), 0) > 0";
    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM Invoices AS i
       LEFT JOIN Clients AS c ON c.Id = i.ClientId
       ${paymentJoin}
       WHERE ${baseCondition}${searchCondition}`,
      searchParams,
    );
    const [rows] = await pool.query(
      `SELECT i.Id AS invoiceId, i.InvoiceNumber AS invoiceNumber,
              i.ClientId AS clientId, c.CompanyName AS clientName,
              i.DueDate AS dueDate, i.CurrencyCode AS currencyCode,
              i.TotalAmount AS invoiceAmount, COALESCE(p.PaidAmount, 0) AS paidAmount,
              GREATEST(i.TotalAmount - COALESCE(p.PaidAmount, 0), 0) AS balanceAmount,
              i.Status AS invoiceStatus
       FROM Invoices AS i
       LEFT JOIN Clients AS c ON c.Id = i.ClientId
       ${paymentJoin}
       WHERE ${baseCondition}${searchCondition}
       ORDER BY i.DueDate ASC, i.InvoiceDate ASC
       LIMIT ? OFFSET ?`,
      [...searchParams, pageSize, offset],
    );
    const today = new Date().toISOString().slice(0, 10);
    res.json({
      items: rows.map((row) => ({
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        clientId: row.clientId,
        clientName: row.clientName || "",
        dueDate: row.dueDate,
        currencyCode: row.currencyCode,
        invoiceAmount: Number(row.invoiceAmount || 0),
        paidAmount: Number(row.paidAmount || 0),
        balanceAmount: Number(row.balanceAmount || 0),
        status: String(row.dueDate).slice(0, 10) < today
          ? "Overdue"
          : Number(row.paidAmount || 0) > 0
            ? "Partially Paid"
            : "Pending",
      })),
      page,
      pageSize,
      totalCount: Number(countRow?.total || 0),
    });
  } catch (error) { next(error); }
}

async function paymentReceipt(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT p.Id AS PaymentId, p.Amount, p.PaymentDate, p.Method,
              p.ReferenceNumber, p.Notes, i.InvoiceNumber, i.CurrencyCode,
              i.TotalAmount AS InvoiceTotal, i.DueDate, c.CompanyName AS ClientName
       FROM Payments AS p
       INNER JOIN Invoices AS i ON i.Id = p.InvoiceId
       LEFT JOIN Clients AS c ON c.Id = i.ClientId
       WHERE p.Id = ? AND p.InvoiceId = ?
       LIMIT 1`,
      [req.params.paymentId, req.params.invoiceId],
    );
    if (!rows.length) return res.status(404).json({ error: "Payment receipt not found." });
    const payment = rows[0];
    const filename = `${String(payment.InvoiceNumber || "invoice")}-receipt-${String(payment.PaymentId)}`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
    res.send(pdfBuffer("Payment Receipt", [
      `Receipt: ${payment.PaymentId}`,
      `Invoice: ${payment.InvoiceNumber || ""}`,
      `Received from: ${payment.ClientName || ""}`,
      `Amount received: ${payment.CurrencyCode || ""} ${payment.Amount || 0}`,
      `Payment date: ${payment.PaymentDate || ""}`,
      `Payment method: ${payment.Method || ""}`,
      `Reference: ${payment.ReferenceNumber || ""}`,
      `Invoice total: ${payment.CurrencyCode || ""} ${payment.InvoiceTotal || 0}`,
      `Invoice due date: ${payment.DueDate || ""}`,
      `Remarks: ${payment.Notes || ""}`,
    ]));
  } catch (error) { next(error); }
}

async function invoicePdf(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM Invoices WHERE Id=? LIMIT 1", [req.params.invoiceId]);
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    const invoice = rows[0];
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=\"${invoice.InvoiceNumber || invoice.Id}.pdf\"`);
    res.send(pdfBuffer(`Invoice ${invoice.InvoiceNumber || invoice.Id}`, [
      `Status: ${invoice.Status || ""}`,
      `Total: ${invoice.TotalAmount || ""}`,
      `Due: ${invoice.DueDate || ""}`,
    ]));
  } catch (error) { next(error); }
}

async function billingPdf(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM BillingRecords WHERE Id=? LIMIT 1", [req.params.billingId]);
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    const billing = rows[0];
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=\"${billing.BillingNumber || billing.Id}.pdf\"`);
    res.send(pdfBuffer(`Billing ${billing.BillingNumber || billing.Id}`, [
      `Status: ${billing.Status || ""}`,
      `Total: ${billing.GrandTotal || ""}`,
      `Period: ${billing.PeriodStart || ""} - ${billing.PeriodEnd || ""}`,
    ]));
  } catch (error) { next(error); }
}

async function safetySlipPdf(req, res, next) {
  try {
    const [rows] = await pool.execute(
      `SELECT s.SlipNumber, s.DocumentDate, s.ApprovalStatus, s.SafetyType,
              s.Priority, s.WorkLocation, s.WorkDescription, s.WorkCategory,
              s.WorkStartDate, s.WorkEndDate, s.WorkStartTime, s.WorkEndTime,
              s.WorkerCount,
              s.PotentialHazards, s.RiskLevel, s.SafetyPrecautions,
              s.PpeChecklist, s.PpeInspectionRemarks, s.SafetyChecklist,
              s.ValidUntil, s.ApprovalDate, s.ApprovalRemarks, s.RejectionReason,
              p.Title AS ProjectSite, c.CompanyName AS ClientName,
              d.Name AS DepartmentName,
              e.EmployeeCode, e.FullName AS EmployeeName,
              supervisor.FullName AS SupervisorName,
              safetyOfficer.FullName AS SafetyOfficerName,
              manager.FullName AS ManagerName,
              creator.Email AS SubmittedBy,
              COALESCE(approvedEmployee.FullName, approver.Email) AS ApprovedBy
       FROM SafetySlips AS s
       LEFT JOIN PostRecords AS p ON p.Id = s.PostRecordId
       LEFT JOIN Clients AS c ON c.Id = p.ClientId
       LEFT JOIN Departments AS d ON d.Id = s.DepartmentId
       LEFT JOIN Employees AS e ON e.Id = s.EmployeeId
       LEFT JOIN Employees AS supervisor ON supervisor.Id = s.SupervisorEmployeeId
       LEFT JOIN Employees AS safetyOfficer ON safetyOfficer.Id = s.SafetyOfficerEmployeeId
       LEFT JOIN Employees AS manager ON manager.Id = s.ManagerEmployeeId
       LEFT JOIN Employees AS approvedEmployee ON approvedEmployee.UserId = s.ApprovedByUserId
       LEFT JOIN AspNetUsers AS creator ON creator.Id = s.CreatedByUserId
       LEFT JOIN AspNetUsers AS approver ON approver.Id = s.ApprovedByUserId
       WHERE s.Id = ?
       LIMIT 1`,
      [req.params.safetySlipId],
    );
    if (!rows.length) return res.status(404).json({ error: "Safety slip not found." });
    const slip = rows[0];
    const hazards = Array.isArray(slip.PotentialHazards)
      ? slip.PotentialHazards.join(", ")
      : String(slip.PotentialHazards || "");
    const ppe = typeof slip.PpeChecklist === "string"
      ? JSON.parse(slip.PpeChecklist || "{}")
      : slip.PpeChecklist || {};
    const checkedPpe = Object.entries(ppe)
      .filter(([, selected]) => selected)
      .map(([name]) => name)
      .join(", ");
    const checklist = typeof slip.SafetyChecklist === "string"
      ? JSON.parse(slip.SafetyChecklist || "{}")
      : slip.SafetyChecklist || {};
    const filename = `${String(slip.SlipNumber || "safety-slip").replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(pdfBuffer("Safety Slip / Work Permit", [
      `Slip No: ${slip.SlipNumber || ""}`,
      `Status: ${slip.ApprovalStatus || ""}`,
      `Slip Date: ${slip.DocumentDate || ""}`,
      `Valid Until: ${slip.ValidUntil || ""}`,
      `Client: ${slip.ClientName || ""}`,
      `Project / Site: ${slip.ProjectSite || ""}`,
      `Department: ${slip.DepartmentName || ""}`,
      `Employee: ${slip.EmployeeName || ""} (${slip.EmployeeCode || ""})`,
      `Supervisor: ${slip.SupervisorName || ""}`,
      `Safety Type: ${slip.SafetyType || ""}`,
      `Priority: ${slip.Priority || ""}`,
      `Work Location: ${slip.WorkLocation || ""}`,
      `Work Category: ${slip.WorkCategory || ""}`,
      `Work Window: ${slip.WorkStartDate || ""} ${slip.WorkStartTime || ""} - ${slip.WorkEndDate || ""} ${slip.WorkEndTime || ""}`,
      `Workers: ${slip.WorkerCount || ""}`,
      `Risk Level: ${slip.RiskLevel || ""}`,
      `Potential Hazards: ${hazards}`,
      `Work Description: ${slip.WorkDescription || ""}`,
      `Safety Precautions: ${slip.SafetyPrecautions || ""}`,
      `PPE Checklist: ${checkedPpe || "None recorded"}`,
      `PPE Inspection Remarks: ${slip.PpeInspectionRemarks || ""}`,
      `Safety Checklist: ${Object.entries(checklist).map(([item, value]) => `${item}: ${value}`).join(", ")}`,
      `Safety Officer: ${slip.SafetyOfficerName || ""}`,
      `Manager: ${slip.ManagerName || ""}`,
      `Submitted By: ${slip.SubmittedBy || ""}`,
      `Approved By: ${slip.ApprovedBy || ""}`,
      `Approval Date: ${slip.ApprovalDate || ""}`,
      `Approval Remarks: ${slip.ApprovalRemarks || ""}`,
      `Rejection Reason: ${slip.RejectionReason || ""}`,
    ]));
  } catch (error) { next(error); }
}

function statusUpdate(table, idColumn, statusColumn = "Status") {
  if (![table, idColumn, statusColumn].every((value) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(value))) {
    throw new Error("Invalid status update configuration");
  }
  return async (req, res, next) => {
    const id = req.params[Object.keys(req.params)[0]];
    const status = req.body?.status || req.params.status || req.body?.[statusColumn] || req.params.billingAction || req.params.invoiceAction ||
      (req.route?.path ? String(req.route.path).split("/").filter(Boolean).pop() : null);
    if (!status) return res.status(400).json({ error: "Status is required" });
    try {
      const [result] = await pool.execute(
        `UPDATE \`${table}\` SET \`${statusColumn}\`=? WHERE \`${idColumn}\`=?`,
        [status, id],
      );
      if (!result.affectedRows) return res.status(404).json({ error: "Not found" });
      res.json({ id, status });
    } catch (error) { next(error); }
  };
}

async function sendAttachment(req, res, next) {
  try {
    const attachmentId = req.params.attachmentId;
    const [rows] = await pool.execute("SELECT * FROM FileAttachments WHERE Id=? LIMIT 1", [attachmentId]);
    if (!rows.length) return res.status(404).json({ error: "Attachment not found" });
    const attachment = rows[0];
    const candidates = [attachment.StorageKey, path.join(uploadRoot, attachment.StorageKey || ""), path.join(uploadRoot, attachment.Id)];
    const file = candidates.find((candidate) => candidate && fs.existsSync(candidate));
    if (!file) return res.status(404).json({ error: "Stored file not found" });
    res.type(attachment.MediaType || "application/octet-stream");
    res.sendFile(path.resolve(file));
  } catch (error) { next(error); }
}

function sendLinkedAttachment(table, entityColumn, attachmentColumn) {
  return async (req, res, next) => {
    const entityId = req.params.enquiryId || req.params.applicationId || req.params.employeeId;
    try {
      const [rows] = await pool.execute(
        `SELECT f.* FROM \`${table}\` l JOIN FileAttachments f ON f.Id=l.\`${attachmentColumn}\` WHERE l.\`${entityColumn}\`=? LIMIT 1`,
        [entityId],
      );
      if (!rows.length) return res.status(404).json({ error: "Attachment not found" });
      req.params.attachmentId = rows[0].Id;
      return sendAttachment(req, res, next);
    } catch (error) { return next(error); }
  };
}

function sendDirectAttachment(table, entityColumn, attachmentColumn) {
  return async (req, res, next) => {
    const entityId = req.params.enquiryId || req.params.applicationId;
    try {
      const [rows] = await pool.execute(
        `SELECT f.* FROM \`${table}\` e JOIN FileAttachments f ON f.Id=e.\`${attachmentColumn}\` WHERE e.\`${entityColumn}\`=? LIMIT 1`,
        [entityId],
      );
      if (!rows.length) return res.status(404).json({ error: "Attachment not found" });
      req.params.attachmentId = rows[0].Id;
      return sendAttachment(req, res, next);
    } catch (error) { return next(error); }
  };
}

async function publicResume(req, res, next) {
  try {
    const [rows] = await pool.execute("SELECT ResumeFileName,ResumeMediaType,ResumeData FROM PublicEmployeeApplications WHERE Id=? LIMIT 1", [req.params.applicationId]);
    if (!rows.length || !rows[0].ResumeData) return res.status(404).json({ error: "Resume not found" });
    res.type(rows[0].ResumeMediaType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${rows[0].ResumeFileName || "resume"}"`);
    res.send(rows[0].ResumeData);
  } catch (error) { next(error); }
}

async function uploadDocument(req, res, next) {
  try {
    const base64 = req.body?.base64 || req.body?.data;
    if (!base64) return res.status(400).json({ error: "base64 file data is required" });
    fs.mkdirSync(uploadRoot, { recursive: true });
    const fileName = path.basename(req.body.fileName || `upload-${Date.now()}`);
    const filePath = path.join(uploadRoot, fileName);
    fs.writeFileSync(filePath, Buffer.from(base64, "base64"));
    const id = require("crypto").randomUUID();
    await pool.execute(
      "INSERT INTO FileAttachments (Id,StorageKey,OriginalFileName,MediaType,ByteLength,UploadedByUserId,UploadedAt,MalwareScanStatus) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(6), 'Pending')",
      [id, filePath, fileName, req.body.mediaType || "application/octet-stream", fs.statSync(filePath).size, req.user?.sub || null],
    );
    res.status(201).json({ id, storageKey: filePath, originalFileName: fileName });
  } catch (error) { next(error); }
}

module.exports = { report, reportDetails, billingDashboard, revenueTrend, exportReport, outstanding, paymentReceipt, invoicePdf, billingPdf, safetySlipPdf, statusUpdate, sendAttachment, sendLinkedAttachment, sendDirectAttachment, publicResume, uploadDocument };
