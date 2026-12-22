SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.EmployeeResumes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeResumes
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeResumes PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        EmployeeId uniqueidentifier NOT NULL,
        AttachmentId uniqueidentifier NOT NULL,
        VerificationStatus nvarchar(24) NOT NULL CONSTRAINT DF_EmployeeResumes_Status DEFAULT N'Pending',
        VerifiedByUserId uniqueidentifier NULL,
        VerifiedAt datetimeoffset NULL,
        CONSTRAINT UQ_EmployeeResumes_Employee UNIQUE (EmployeeId),
        CONSTRAINT UQ_EmployeeResumes_Attachment UNIQUE (AttachmentId),
        CONSTRAINT CK_EmployeeResumes_Status CHECK (VerificationStatus IN (N'Pending',N'Approved',N'Rejected')),
        CONSTRAINT FK_EmployeeResumes_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        CONSTRAINT FK_EmployeeResumes_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id),
        CONSTRAINT FK_EmployeeResumes_Verifier FOREIGN KEY (VerifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
END;

IF OBJECT_ID(N'dbo.EmployeeProfilePhotographs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeProfilePhotographs
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeProfilePhotographs PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        EmployeeId uniqueidentifier NOT NULL,
        AttachmentId uniqueidentifier NOT NULL,
        VerificationStatus nvarchar(24) NOT NULL CONSTRAINT DF_EmployeeProfilePhotographs_Status DEFAULT N'Pending',
        VerifiedByUserId uniqueidentifier NULL,
        VerifiedAt datetimeoffset NULL,
        CONSTRAINT UQ_EmployeeProfilePhotographs_Employee UNIQUE (EmployeeId),
        CONSTRAINT UQ_EmployeeProfilePhotographs_Attachment UNIQUE (AttachmentId),
        CONSTRAINT CK_EmployeeProfilePhotographs_Status CHECK (VerificationStatus IN (N'Pending',N'Approved',N'Rejected')),
        CONSTRAINT FK_EmployeeProfilePhotographs_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
        CONSTRAINT FK_EmployeeProfilePhotographs_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id),
        CONSTRAINT FK_EmployeeProfilePhotographs_Verifier FOREIGN KEY (VerifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
END;

GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

;WITH ResumeCandidates AS
(
    SELECT
        document.Id,
        document.EmployeeId,
        document.AttachmentId,
        document.VerificationStatus,
        document.VerifiedByUserId,
        document.VerifiedAt,
        ROW_NUMBER() OVER (
            PARTITION BY document.EmployeeId
            ORDER BY attachment.UploadedAt DESC, document.Id DESC) AS RowNumber
    FROM dbo.EmployeeDocuments document
    INNER JOIN dbo.FileAttachments attachment ON attachment.Id = document.AttachmentId
    WHERE LTRIM(RTRIM(document.DocumentType)) = N'Resume'
)
INSERT INTO dbo.EmployeeResumes
    (Id, EmployeeId, AttachmentId, VerificationStatus, VerifiedByUserId, VerifiedAt)
SELECT
    candidate.Id,
    candidate.EmployeeId,
    candidate.AttachmentId,
    candidate.VerificationStatus,
    candidate.VerifiedByUserId,
    candidate.VerifiedAt
FROM ResumeCandidates candidate
WHERE candidate.RowNumber = 1
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.EmployeeResumes resume
      WHERE resume.EmployeeId = candidate.EmployeeId);

;WITH PhotographCandidates AS
(
    SELECT
        document.Id,
        document.EmployeeId,
        document.AttachmentId,
        document.VerificationStatus,
        document.VerifiedByUserId,
        document.VerifiedAt,
        ROW_NUMBER() OVER (
            PARTITION BY document.EmployeeId
            ORDER BY attachment.UploadedAt DESC, document.Id DESC) AS RowNumber
    FROM dbo.EmployeeDocuments document
    INNER JOIN dbo.FileAttachments attachment ON attachment.Id = document.AttachmentId
    WHERE LTRIM(RTRIM(document.DocumentType)) IN (N'Profile Photograph', N'Profile Photo')
)
INSERT INTO dbo.EmployeeProfilePhotographs
    (Id, EmployeeId, AttachmentId, VerificationStatus, VerifiedByUserId, VerifiedAt)
SELECT
    candidate.Id,
    candidate.EmployeeId,
    candidate.AttachmentId,
    candidate.VerificationStatus,
    candidate.VerifiedByUserId,
    candidate.VerifiedAt
FROM PhotographCandidates candidate
WHERE candidate.RowNumber = 1
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.EmployeeProfilePhotographs photograph
      WHERE photograph.EmployeeId = candidate.EmployeeId);

DELETE document
FROM dbo.EmployeeDocuments document
INNER JOIN dbo.EmployeeResumes resume ON resume.Id = document.Id;

DELETE document
FROM dbo.EmployeeDocuments document
INNER JOIN dbo.EmployeeProfilePhotographs photograph ON photograph.Id = document.Id;

COMMIT TRANSACTION;
