/*
    Adds client first-login state, single-use OTP challenges, and password-change
    audit metadata. Apply after the existing client approval workflow schema.
    No passwords or OTP values are stored in plaintext.
*/

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.AspNetUsers', N'ClientAccountStatus') IS NULL
    ALTER TABLE dbo.AspNetUsers ADD ClientAccountStatus nvarchar(40) NULL;
IF COL_LENGTH(N'dbo.AspNetUsers', N'FirstTimeLogin') IS NULL
    ALTER TABLE dbo.AspNetUsers ADD FirstTimeLogin bit NOT NULL
        CONSTRAINT DF_AspNetUsers_FirstTimeLogin DEFAULT 0;
IF COL_LENGTH(N'dbo.AspNetUsers', N'MustChangePassword') IS NULL
    ALTER TABLE dbo.AspNetUsers ADD MustChangePassword bit NOT NULL
        CONSTRAINT DF_AspNetUsers_MustChangePassword DEFAULT 0;
IF COL_LENGTH(N'dbo.AspNetUsers', N'TemporaryPasswordExpiresAt') IS NULL
    ALTER TABLE dbo.AspNetUsers ADD TemporaryPasswordExpiresAt datetimeoffset NULL;
GO

UPDATE account
SET ClientAccountStatus = CASE client.RegistrationStatus
        WHEN N'Approved' THEN N'Active'
        WHEN N'Rejected' THEN N'Rejected'
        WHEN N'Suspended' THEN N'Suspended'
        WHEN N'Inactive' THEN N'Suspended'
        ELSE N'PendingApproval'
    END
FROM dbo.AspNetUsers AS account
INNER JOIN dbo.Clients AS client ON client.UserId = account.Id
WHERE account.ClientAccountStatus IS NULL;
GO

IF NOT EXISTS
(
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_AspNetUsers_ClientAccountStatus'
      AND parent_object_id = OBJECT_ID(N'dbo.AspNetUsers')
)
BEGIN
    ALTER TABLE dbo.AspNetUsers WITH CHECK
        ADD CONSTRAINT CK_AspNetUsers_ClientAccountStatus CHECK
        (
            ClientAccountStatus IS NULL OR ClientAccountStatus IN
            (
                N'PendingApproval',
                N'ApprovedPasswordSetupPending',
                N'Active',
                N'Rejected',
                N'Suspended'
            )
        );
END;
GO

IF OBJECT_ID(N'dbo.ClientAuthChallenges', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ClientAuthChallenges
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientAuthChallenges PRIMARY KEY,
        UserId uniqueidentifier NOT NULL,
        Purpose nvarchar(24) NOT NULL,
        EmailOtpHash nvarchar(512) NULL,
        MobileOtpHash nvarchar(512) NULL,
        ResetTokenHash nvarchar(64) NULL,
        ResetTokenExpiresAt datetimeoffset NULL,
        EmailVerifiedAt datetimeoffset NULL,
        MobileVerifiedAt datetimeoffset NULL,
        ExpiresAt datetimeoffset NULL,
        LastSentAt datetimeoffset NULL,
        ResendAvailableAt datetimeoffset NULL,
        ConsumedAt datetimeoffset NULL,
        FailedAttempts int NOT NULL CONSTRAINT DF_ClientAuthChallenges_FailedAttempts DEFAULT 0,
        CreatedAt datetimeoffset NOT NULL
            CONSTRAINT DF_ClientAuthChallenges_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt datetimeoffset NOT NULL
            CONSTRAINT DF_ClientAuthChallenges_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CreatedByUserId uniqueidentifier NOT NULL,
        UpdatedByUserId uniqueidentifier NOT NULL,
        Version rowversion NOT NULL,
        CONSTRAINT CK_ClientAuthChallenges_Purpose
            CHECK (Purpose IN (N'PasswordSetup', N'PasswordReset')),
        CONSTRAINT CK_ClientAuthChallenges_FailedAttempts
            CHECK (FailedAttempts >= 0),
        CONSTRAINT FK_ClientAuthChallenges_User
            FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ClientAuthChallenges_CreatedBy
            FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
        CONSTRAINT FK_ClientAuthChallenges_UpdatedBy
            FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
    CREATE UNIQUE INDEX UX_ClientAuthChallenges_User_Purpose_Active
        ON dbo.ClientAuthChallenges(UserId, Purpose)
        WHERE ConsumedAt IS NULL;
END;
GO

IF COL_LENGTH(N'dbo.ClientAuthChallenges', N'ResetTokenHash') IS NULL
    ALTER TABLE dbo.ClientAuthChallenges ADD ResetTokenHash nvarchar(64) NULL;
IF COL_LENGTH(N'dbo.ClientAuthChallenges', N'ResetTokenExpiresAt') IS NULL
    ALTER TABLE dbo.ClientAuthChallenges ADD ResetTokenExpiresAt datetimeoffset NULL;
GO

IF NOT EXISTS
(
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_ClientAuthChallenges_User_Purpose_UpdatedAt'
      AND object_id = OBJECT_ID(N'dbo.ClientAuthChallenges')
)
    CREATE INDEX IX_ClientAuthChallenges_User_Purpose_UpdatedAt
        ON dbo.ClientAuthChallenges(UserId, Purpose, UpdatedAt);
GO

IF OBJECT_ID(N'dbo.ClientPasswordHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ClientPasswordHistory
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientPasswordHistory PRIMARY KEY,
        UserId uniqueidentifier NOT NULL,
        ChangedByUserId uniqueidentifier NULL,
        ChangeType nvarchar(40) NOT NULL,
        ChangedAt datetimeoffset NOT NULL
            CONSTRAINT DF_ClientPasswordHistory_ChangedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ClientPasswordHistory_User
            FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ClientPasswordHistory_ChangedBy
            FOREIGN KEY (ChangedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
    CREATE INDEX IX_ClientPasswordHistory_User_ChangedAt
        ON dbo.ClientPasswordHistory(UserId, ChangedAt);
END;
GO

COMMIT TRANSACTION;
GO
