/*
    Extends the existing client registration workflow with reviewer assignment,
    document verification remarks, and immutable approval history.
    Apply after 016_guid_primary_keys.sql where that legacy migration is required.
*/

IF COL_LENGTH('dbo.Clients', 'AssignedReviewerUserId') IS NULL
    ALTER TABLE dbo.Clients ADD AssignedReviewerUserId uniqueidentifier NULL;
GO

IF COL_LENGTH('dbo.Clients', 'AssignedReviewerUserId') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Clients_AssignedReviewer')
    ALTER TABLE dbo.Clients WITH CHECK
        ADD CONSTRAINT FK_Clients_AssignedReviewer
        FOREIGN KEY (AssignedReviewerUserId) REFERENCES dbo.AspNetUsers(Id);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Clients')
      AND name = N'IX_Clients_AssignedReviewerUserId')
    CREATE INDEX IX_Clients_AssignedReviewerUserId
        ON dbo.Clients(AssignedReviewerUserId);
GO

IF COL_LENGTH('dbo.ClientDocuments', 'VerificationRemarks') IS NULL
    ALTER TABLE dbo.ClientDocuments ADD VerificationRemarks nvarchar(1000) NULL;
GO

IF OBJECT_ID(N'dbo.CK_ClientDocuments_Status', N'C') IS NOT NULL
    ALTER TABLE dbo.ClientDocuments DROP CONSTRAINT CK_ClientDocuments_Status;
GO

ALTER TABLE dbo.ClientDocuments WITH CHECK
    ADD CONSTRAINT CK_ClientDocuments_Status CHECK
    (VerificationStatus IN (N'Pending',N'Approved',N'Rejected',N'Superseded'));
GO

IF OBJECT_ID(N'dbo.CK_Clients_RegistrationStatus', N'C') IS NOT NULL
    ALTER TABLE dbo.Clients DROP CONSTRAINT CK_Clients_RegistrationStatus;
GO

ALTER TABLE dbo.Clients WITH CHECK
    ADD CONSTRAINT CK_Clients_RegistrationStatus CHECK
    (RegistrationStatus IN
        (N'Draft',N'Submitted',N'Pending Assignment',N'Under Review',N'Documents Pending',
         N'Verification In Progress',N'Clarification Required',N'Resubmitted',N'Approval Pending',
         N'On Hold',N'Approved',N'Rejected',N'Suspended',N'Inactive'));
GO

IF OBJECT_ID(N'dbo.ClientApprovalHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ClientApprovalHistory
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientApprovalHistory PRIMARY KEY,
        ClientId uniqueidentifier NOT NULL,
        ActorUserId uniqueidentifier NULL,
        Action nvarchar(80) NOT NULL,
        Remarks nvarchar(2000) NULL,
        OccurredAt datetimeoffset NOT NULL
            CONSTRAINT DF_ClientApprovalHistory_OccurredAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ClientApprovalHistory_Clients
            FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ClientApprovalHistory_Actor
            FOREIGN KEY (ActorUserId) REFERENCES dbo.AspNetUsers(Id)
    );
    CREATE INDEX IX_ClientApprovalHistory_Client_OccurredAt
        ON dbo.ClientApprovalHistory(ClientId, OccurredAt);
END;
GO
