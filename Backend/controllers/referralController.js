const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const pool = require("../config/database");

const uploadRoot = process.env.UPLOAD_ROOT || "C:\\ERP\\Uploads";

async function create(req, res, next) {
  let connection;
  let transactionOpen = false;
  let resumePath;
  try {
    const body = req.body || {};
    const referredName = String(body.candidateFullName || body.referredName || "").trim();
    const candidateEmail = String(body.candidateEmail || body.emailAddress || "").trim();
    if (!referredName || !candidateEmail) {
      return res.status(400).json({ error: "Candidate full name and email address are required." });
    }

    const [users] = await pool.execute(
      "SELECT Id FROM AspNetUsers WHERE Id = ? LIMIT 1",
      [req.user.sub],
    );
    if (!users.length) return res.status(404).json({ error: "Referrer account not found." });

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;

    let resumeAttachmentId = null;
    if (req.file) {
      resumeAttachmentId = crypto.randomUUID();
      await fs.mkdir(uploadRoot, { recursive: true });
      resumePath = path.join(uploadRoot, `${resumeAttachmentId}${path.extname(req.file.originalname).toLowerCase()}`);
      await fs.writeFile(resumePath, req.file.buffer, { flag: "wx" });
      await connection.execute(
        `INSERT INTO FileAttachments
          (Id, StorageKey, OriginalFileName, MediaType, ByteLength, UploadedByUserId, UploadedAt, MalwareScanStatus)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6), 'Pending')`,
        [resumeAttachmentId, path.basename(resumePath), req.file.originalname, req.file.mimetype, req.file.size, req.user.sub],
      );
    }

    const referralId = crypto.randomUUID();
    await connection.execute(
      `INSERT INTO Referrals
        (Id, ReferrerUserId, Category, ReferredName, ReferredContact, CandidateEmail,
         AlternativeMobile, Gender, DateOfBirth, CurrentLocation, PreferredLocation,
         HighestQualification, TotalExperience, RelevantExperience, CurrentCompany,
         CurrentCTC, ExpectedCTC, NoticePeriod, Skills, DesignationAppliedFor, JobPosition,
         Details, AdditionalComments, Status, Stage, ResumeAttachmentId, SubmittedAt, Version)
       VALUES (?, ?, 'Man Power', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', 'Submitted', ?, UTC_TIMESTAMP(6), 1)`,
      [
        referralId,
        req.user.sub,
        referredName,
        body.mobileNumber || null,
        candidateEmail,
        body.alternativeMobileNumber || null,
        body.gender || null,
        body.dateOfBirth || null,
        body.currentLocation || null,
        body.preferredLocation || null,
        body.highestQualification || null,
        body.totalExperience || null,
        body.relevantExperience || null,
        body.currentCompany || null,
        body.currentCTC || null,
        body.expectedCTC || null,
        body.noticePeriod || null,
        body.skills || null,
        body.designationAppliedFor || null,
        body.jobPosition || null,
        body.additionalComments || null,
        body.additionalComments || null,
        resumeAttachmentId,
      ],
    );
    await connection.commit();
    transactionOpen = false;
    res.status(201).json({ id: referralId, status: "Submitted", stage: "Submitted" });
  } catch (error) {
    if (connection && transactionOpen) await connection.rollback();
    if (resumePath) await fs.rm(resumePath, { force: true }).catch(() => {});
    next(error);
  } finally {
    if (connection) connection.release();
  }
}

async function dashboard(req, res, next) {
  try {
    const [[counts]] = await pool.execute(
      `SELECT
        COUNT(*) AS totalReferrals,
        SUM(Stage = 'Submitted' OR Status = 'Submitted') AS pendingReferrals,
        SUM(Stage = 'Under Review') AS underReview,
        SUM(Stage = 'Shortlisted') AS shortlistedCandidates,
        SUM(Stage = 'Interview Scheduled') AS interviewScheduled,
        SUM(Stage = 'Selected') AS selectedCandidates,
        SUM(Stage = 'Successfully Joined') AS successfullyJoined
       FROM Referrals`,
    );
    const [[earnings]] = await pool.execute(
      `SELECT
        COALESCE(SUM(Amount), 0) AS totalEarnings,
        COALESCE(SUM(CASE WHEN Status IN ('Pending', 'Approved') THEN Amount ELSE 0 END), 0) AS pendingPayments,
        COALESCE(SUM(CASE WHEN Status = 'Paid' THEN Amount ELSE 0 END), 0) AS paidAmount
       FROM ReferralRewards`,
    );
    const [monthly] = await pool.execute(
      `SELECT DATE_FORMAT(SubmittedAt, '%Y-%m') AS month, COUNT(*) AS referrals
       FROM Referrals
       GROUP BY DATE_FORMAT(SubmittedAt, '%Y-%m')
       ORDER BY month DESC LIMIT 12`,
    );
    const [recent] = await pool.execute(
      `SELECT r.Id AS id, r.ReferredName AS candidateName, r.CandidateEmail AS email,
              r.Stage AS stage, r.Status AS status, r.SubmittedAt AS submittedAt
       FROM Referrals r ORDER BY r.SubmittedAt DESC LIMIT 10`,
    );
    const [transactions] = await pool.execute(
      `SELECT rr.Id AS id, r.ReferredName AS candidateName, rr.Amount AS amount,
              rr.CurrencyCode AS currencyCode, rr.Status AS status, rr.PaidAt AS paidAt
       FROM ReferralRewards rr
       LEFT JOIN Referrals r ON r.Id = rr.ReferralId
       ORDER BY COALESCE(rr.PaidAt, rr.ApprovedAt, rr.Id) DESC LIMIT 10`,
    );
    res.json({
      cards: {
        totalReferrals: Number(counts.totalReferrals || 0),
        pendingReferrals: Number(counts.pendingReferrals || 0),
        underReview: Number(counts.underReview || 0),
        shortlistedCandidates: Number(counts.shortlistedCandidates || 0),
        interviewScheduled: Number(counts.interviewScheduled || 0),
        selectedCandidates: Number(counts.selectedCandidates || 0),
        successfullyJoined: Number(counts.successfullyJoined || 0),
        totalEarnings: Number(earnings.totalEarnings || 0),
        pendingPayments: Number(earnings.pendingPayments || 0),
        paidAmount: Number(earnings.paidAmount || 0),
      },
      recent,
      monthly: monthly.reverse(),
      transactions,
    });
  } catch (error) {
    next(error);
  }
}

async function review(req, res, next) {
  const status = String(req.body?.status || "").trim();
  const stageByStatus = {
    Submitted: "Submitted",
    "Under Review": "Under Review",
    Approved: "Selected",
    Rejected: "Rejected",
  };
  if (!stageByStatus[status]) return res.status(400).json({ error: "Invalid referral status." });
  try {
    const [result] = await pool.execute(
      `UPDATE Referrals
       SET Status = ?, Stage = ?, ReviewedByUserId = ?, ReviewedAt = UTC_TIMESTAMP(6)
       WHERE Id = ?`,
      [status, stageByStatus[status], req.user.sub, req.params.referralId],
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Referral not found." });
    res.json({ id: req.params.referralId, status, stage: stageByStatus[status] });
  } catch (error) {
    next(error);
  }
}

module.exports = { create, dashboard, review };
