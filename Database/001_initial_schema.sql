/*
    ERPAurstech initial relational design for SQL Server.
    Review docs/architecture.md before deployment.
    Apply via reviewed EF Core migrations in production; do not run against
    a live database without backup and migration approval.
*/

SET XACT_ABORT ON;
BEGIN TRANSACTION;

CREATE TABLE dbo.AspNetRoles
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_AspNetRoles PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    Name nvarchar(256) NULL,
    NormalizedName nvarchar(256) NULL,
    ConcurrencyStamp nvarchar(max) NULL
);
CREATE UNIQUE INDEX UX_AspNetRoles_NormalizedName
    ON dbo.AspNetRoles(NormalizedName) WHERE NormalizedName IS NOT NULL;

CREATE TABLE dbo.AspNetUsers
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_AspNetUsers PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    UserName nvarchar(256) NULL,
    NormalizedUserName nvarchar(256) NULL,
    Email nvarchar(256) NULL,
    NormalizedEmail nvarchar(256) NULL,
    EmailConfirmed bit NOT NULL CONSTRAINT DF_AspNetUsers_EmailConfirmed DEFAULT 0,
    PasswordHash nvarchar(max) NULL,
    SecurityStamp nvarchar(max) NULL,
    ConcurrencyStamp nvarchar(max) NULL,
    PhoneNumber nvarchar(max) NULL,
    PhoneNumberConfirmed bit NOT NULL CONSTRAINT DF_AspNetUsers_PhoneConfirmed DEFAULT 0,
    TwoFactorEnabled bit NOT NULL CONSTRAINT DF_AspNetUsers_TwoFactor DEFAULT 0,
    LockoutEnd datetimeoffset NULL,
    LockoutEnabled bit NOT NULL CONSTRAINT DF_AspNetUsers_LockoutEnabled DEFAULT 1,
    AccessFailedCount int NOT NULL CONSTRAINT DF_AspNetUsers_AccessFailed DEFAULT 0,
    IsActive bit NOT NULL CONSTRAINT DF_AspNetUsers_IsActive DEFAULT 1,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_AspNetUsers_CreatedAt DEFAULT SYSUTCDATETIME(),
    ClientAccountStatus nvarchar(40) NULL,
    FirstTimeLogin bit NOT NULL CONSTRAINT DF_AspNetUsers_FirstTimeLogin DEFAULT 0,
    MustChangePassword bit NOT NULL CONSTRAINT DF_AspNetUsers_MustChangePassword DEFAULT 0,
    TemporaryPasswordExpiresAt datetimeoffset NULL,
    CONSTRAINT CK_AspNetUsers_ClientAccountStatus CHECK
        (ClientAccountStatus IS NULL OR ClientAccountStatus IN
            (N'PendingApproval',N'ApprovedPasswordSetupPending',N'Active',N'Rejected',N'Suspended'))
);
CREATE UNIQUE INDEX UX_AspNetUsers_NormalizedUserName
    ON dbo.AspNetUsers(NormalizedUserName) WHERE NormalizedUserName IS NOT NULL;
CREATE INDEX IX_AspNetUsers_NormalizedEmail ON dbo.AspNetUsers(NormalizedEmail);

CREATE TABLE dbo.AspNetUserRoles
(
    UserId uniqueidentifier NOT NULL,
    RoleId uniqueidentifier NOT NULL,
    CONSTRAINT PK_AspNetUserRoles PRIMARY KEY (UserId, RoleId),
    CONSTRAINT FK_AspNetUserRoles_Users FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE,
    CONSTRAINT FK_AspNetUserRoles_Roles FOREIGN KEY (RoleId) REFERENCES dbo.AspNetRoles(Id) ON DELETE CASCADE
);
CREATE INDEX IX_AspNetUserRoles_RoleId ON dbo.AspNetUserRoles(RoleId);

CREATE TABLE dbo.AspNetUserClaims
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_AspNetUserClaims PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    UserId uniqueidentifier NOT NULL,
    ClaimType nvarchar(max) NULL,
    ClaimValue nvarchar(max) NULL,
    CONSTRAINT FK_AspNetUserClaims_Users FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE
);
CREATE INDEX IX_AspNetUserClaims_UserId ON dbo.AspNetUserClaims(UserId);

CREATE TABLE dbo.AspNetRoleClaims
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_AspNetRoleClaims PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    RoleId uniqueidentifier NOT NULL,
    ClaimType nvarchar(max) NULL,
    ClaimValue nvarchar(max) NULL,
    CONSTRAINT FK_AspNetRoleClaims_Roles FOREIGN KEY (RoleId) REFERENCES dbo.AspNetRoles(Id) ON DELETE CASCADE
);
CREATE INDEX IX_AspNetRoleClaims_RoleId ON dbo.AspNetRoleClaims(RoleId);

CREATE TABLE dbo.Permissions
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Permissions PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    [Key] nvarchar(160) NOT NULL,
    Description nvarchar(500) NOT NULL,
    CONSTRAINT UQ_Permissions_Key UNIQUE ([Key])
);

CREATE TABLE dbo.RolePermissions
(
    RoleId uniqueidentifier NOT NULL,
    PermissionId uniqueidentifier NOT NULL,
    [Grant] nvarchar(80) NOT NULL CONSTRAINT DF_RolePermissions_Grant DEFAULT N'No',
    UpdatedAt datetimeoffset NOT NULL CONSTRAINT DF_RolePermissions_UpdatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedByUserId uniqueidentifier NULL,
    CONSTRAINT PK_RolePermissions PRIMARY KEY (RoleId, PermissionId),
    CONSTRAINT CK_RolePermissions_Grant CHECK ([Grant] IN
        (N'No',N'Yes',N'Own',N'Limited',N'Before approval',N'Request',N'Request changes',
         N'Own employees',N'Assigned',N'Before review')),
    CONSTRAINT FK_RolePermissions_Role FOREIGN KEY (RoleId) REFERENCES dbo.AspNetRoles(Id) ON DELETE CASCADE,
    CONSTRAINT FK_RolePermissions_Permission FOREIGN KEY (PermissionId) REFERENCES dbo.Permissions(Id) ON DELETE CASCADE,
    CONSTRAINT FK_RolePermissions_UpdatedBy FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_RolePermissions_PermissionId ON dbo.RolePermissions(PermissionId);

CREATE TABLE dbo.AspNetUserLogins
(
    LoginProvider nvarchar(128) NOT NULL,
    ProviderKey nvarchar(128) NOT NULL,
    ProviderDisplayName nvarchar(max) NULL,
    UserId uniqueidentifier NOT NULL,
    CONSTRAINT PK_AspNetUserLogins PRIMARY KEY (LoginProvider, ProviderKey),
    CONSTRAINT FK_AspNetUserLogins_Users FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE
);
CREATE INDEX IX_AspNetUserLogins_UserId ON dbo.AspNetUserLogins(UserId);

CREATE TABLE dbo.AspNetUserTokens
(
    UserId uniqueidentifier NOT NULL,
    LoginProvider nvarchar(128) NOT NULL,
    Name nvarchar(128) NOT NULL,
    Value nvarchar(max) NULL,
    CONSTRAINT PK_AspNetUserTokens PRIMARY KEY (UserId, LoginProvider, Name),
    CONSTRAINT FK_AspNetUserTokens_Users FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE
);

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
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_ClientAuthChallenges_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt datetimeoffset NOT NULL CONSTRAINT DF_ClientAuthChallenges_UpdatedAt DEFAULT SYSUTCDATETIME(),
    CreatedByUserId uniqueidentifier NOT NULL,
    UpdatedByUserId uniqueidentifier NOT NULL,
    Version rowversion NOT NULL,
    CONSTRAINT CK_ClientAuthChallenges_Purpose CHECK
        (Purpose IN (N'PasswordSetup',N'PasswordReset')),
    CONSTRAINT CK_ClientAuthChallenges_FailedAttempts CHECK (FailedAttempts >= 0),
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
CREATE INDEX IX_ClientAuthChallenges_User_Purpose_UpdatedAt
    ON dbo.ClientAuthChallenges(UserId, Purpose, UpdatedAt);

CREATE TABLE dbo.ClientPasswordHistory
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientPasswordHistory PRIMARY KEY,
    UserId uniqueidentifier NOT NULL,
    ChangedByUserId uniqueidentifier NULL,
    ChangeType nvarchar(40) NOT NULL,
    ChangedAt datetimeoffset NOT NULL CONSTRAINT DF_ClientPasswordHistory_ChangedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ClientPasswordHistory_User
        FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ClientPasswordHistory_ChangedBy
        FOREIGN KEY (ChangedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_ClientPasswordHistory_User_ChangedAt
    ON dbo.ClientPasswordHistory(UserId, ChangedAt);

CREATE TABLE dbo.Clients
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Clients PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ClientCode nvarchar(32) NOT NULL,
    UserId uniqueidentifier NULL,
    CompanyName nvarchar(200) NOT NULL,
    ContactPersonName nvarchar(160) NOT NULL,
    MobileNumber nvarchar(32) NOT NULL,
    Email nvarchar(256) NOT NULL,
    CompanyAddress nvarchar(500) NOT NULL,
    PresentAddress nvarchar(500) NULL,
    CountryId uniqueidentifier NULL,
    StateId uniqueidentifier NULL,
    DistrictId uniqueidentifier NULL,
    GstNumber nvarchar(32) NULL,
    BusinessCategory nvarchar(100) NULL,
    RegistrationStatus nvarchar(24) NOT NULL CONSTRAINT DF_Clients_Status DEFAULT N'Submitted',
    AssignedReviewerUserId uniqueidentifier NULL,
    ReviewedByUserId uniqueidentifier NULL,
    ReviewedAt datetimeoffset NULL,
    ReviewNotes nvarchar(1000) NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_Clients_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt datetimeoffset NULL,
    Version rowversion NOT NULL,
    CONSTRAINT UQ_Clients_ClientCode UNIQUE (ClientCode),
    CONSTRAINT UQ_Clients_UserId UNIQUE (UserId),
    CONSTRAINT CK_Clients_RegistrationStatus CHECK (RegistrationStatus IN (N'Draft',N'Submitted',N'Pending Assignment',N'Under Review',N'Documents Pending',N'Verification In Progress',N'Clarification Required',N'Resubmitted',N'Approval Pending',N'On Hold',N'Approved',N'Rejected',N'Suspended',N'Inactive')),
    CONSTRAINT FK_Clients_User FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Clients_AssignedReviewer FOREIGN KEY (AssignedReviewerUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Clients_Reviewer FOREIGN KEY (ReviewedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_Clients_Status_CreatedAt ON dbo.Clients(RegistrationStatus, CreatedAt DESC);
CREATE INDEX IX_Clients_CompanyName ON dbo.Clients(CompanyName);
CREATE INDEX IX_Clients_AssignedReviewerUserId ON dbo.Clients(AssignedReviewerUserId);

CREATE TABLE dbo.Countries
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Countries PRIMARY KEY,
    Name nvarchar(100) NOT NULL,
    CONSTRAINT UQ_Countries_Name UNIQUE (Name)
);

CREATE TABLE dbo.States
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_States PRIMARY KEY,
    CountryId uniqueidentifier NOT NULL,
    Name nvarchar(100) NOT NULL,
    CONSTRAINT UQ_States_Country_Name UNIQUE (CountryId, Name),
    CONSTRAINT FK_States_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id)
);

CREATE TABLE dbo.Districts
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Districts PRIMARY KEY,
    StateId uniqueidentifier NOT NULL,
    Name nvarchar(100) NOT NULL,
    CONSTRAINT UQ_Districts_State_Name UNIQUE (StateId, Name),
    CONSTRAINT FK_Districts_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id)
);
ALTER TABLE dbo.Clients ADD
    CONSTRAINT FK_Clients_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id),
    CONSTRAINT FK_Clients_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id),
    CONSTRAINT FK_Clients_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id);

CREATE TABLE dbo.Employees
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Employees PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeCode nvarchar(32) NOT NULL,
    UserId uniqueidentifier NULL,
    FullName nvarchar(160) NOT NULL,
    DateOfBirth date NULL,
    Gender nvarchar(30) NULL,
    MobileNumber nvarchar(32) NOT NULL,
    Email nvarchar(256) NOT NULL,
    CityLocation nvarchar(160) NULL,
    HighestQualification nvarchar(160) NULL,
    Skills nvarchar(1000) NULL,
    Designation nvarchar(160) NULL,
    Department nvarchar(160) NULL,
    EmployeeSource nvarchar(100) NULL,
    CreatedByUserId uniqueidentifier NULL,
    CountryId uniqueidentifier NULL,
    StateId uniqueidentifier NULL,
    DistrictId uniqueidentifier NULL,
    PanCiphertext nvarchar(max) NULL,
    PanLastFour char(4) NULL,
    AadhaarCiphertext nvarchar(max) NULL,
    AadhaarLastFour char(4) NULL,
    TotalExperienceYears decimal(5,2) NULL,
    EmploymentStatus nvarchar(24) NOT NULL CONSTRAINT DF_Employees_Status DEFAULT N'Pending',
    RegistrationStatus nvarchar(24) NOT NULL CONSTRAINT DF_Employees_RegistrationStatus DEFAULT N'Submitted',
    JoiningDate date NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_Employees_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt datetimeoffset NULL,
    Version rowversion NOT NULL,
    CONSTRAINT UQ_Employees_EmployeeCode UNIQUE (EmployeeCode),
    CONSTRAINT CK_Employees_Experience CHECK (TotalExperienceYears IS NULL OR TotalExperienceYears >= 0),
    CONSTRAINT CK_Employees_EmploymentStatus CHECK (EmploymentStatus IN (N'Pending',N'Active',N'On Leave',N'Inactive',N'Terminated')),
    CONSTRAINT CK_Employees_RegistrationStatus CHECK (RegistrationStatus IN (N'Draft',N'Submitted',N'Under Review',N'Approved',N'Rejected')),
    CONSTRAINT FK_Employees_User FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Employees_CreatedByUser FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Employees_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id),
    CONSTRAINT FK_Employees_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id),
    CONSTRAINT FK_Employees_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id)
);
CREATE UNIQUE INDEX UQ_Employees_UserId ON dbo.Employees(UserId) WHERE UserId IS NOT NULL;
CREATE INDEX IX_Employees_Name ON dbo.Employees(FullName);
CREATE INDEX IX_Employees_Status ON dbo.Employees(EmploymentStatus, RegistrationStatus);

CREATE TABLE dbo.PermanentAddress
(
    EmployeeId uniqueidentifier NOT NULL CONSTRAINT PK_PermanentAddress PRIMARY KEY,
    AddressLine1 nvarchar(500) NOT NULL,
    AddressLine2 nvarchar(500) NULL,
    CountryId uniqueidentifier NULL,
    StateId uniqueidentifier NULL,
    City nvarchar(160) NULL,
    DistrictId uniqueidentifier NULL,
    PinCode nvarchar(20) NULL,
    Landmark nvarchar(200) NULL,
    CONSTRAINT FK_PermanentAddress_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
    CONSTRAINT FK_PermanentAddress_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id),
    CONSTRAINT FK_PermanentAddress_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id),
    CONSTRAINT FK_PermanentAddress_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id)
);

CREATE TABLE dbo.PresentAddress
(
    EmployeeId uniqueidentifier NOT NULL CONSTRAINT PK_PresentAddress PRIMARY KEY,
    AddressLine1 nvarchar(500) NOT NULL,
    AddressLine2 nvarchar(500) NULL,
    CountryId uniqueidentifier NULL,
    StateId uniqueidentifier NULL,
    City nvarchar(160) NULL,
    DistrictId uniqueidentifier NULL,
    PinCode nvarchar(20) NULL,
    Landmark nvarchar(200) NULL,
    IsSameAsPermanent bit NOT NULL CONSTRAINT DF_PresentAddress_IsSameAsPermanent DEFAULT 0,
    CONSTRAINT FK_PresentAddress_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
    CONSTRAINT FK_PresentAddress_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id),
    CONSTRAINT FK_PresentAddress_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id),
    CONSTRAINT FK_PresentAddress_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id)
);

CREATE TABLE dbo.Designations
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Designations PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    Name nvarchar(160) NOT NULL,
    CONSTRAINT UQ_Designations_Name UNIQUE (Name)
);

CREATE TABLE dbo.Departments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Departments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    Name nvarchar(160) NOT NULL,
    CONSTRAINT UQ_Departments_Name UNIQUE (Name)
);

CREATE TABLE dbo.Qualifications
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Qualifications PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    Name nvarchar(160) NOT NULL,
    CONSTRAINT UQ_Qualifications_Name UNIQUE (Name)
);

CREATE TABLE dbo.Companies
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Companies PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    CompanyName nvarchar(200) NOT NULL,
    CONSTRAINT UQ_Companies_CompanyName UNIQUE (CompanyName)
);

CREATE TABLE dbo.EducationalQualifications
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EducationalQualifications PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    Qualification nvarchar(160) NOT NULL,
    Institution nvarchar(200) NULL,
    FieldOfStudy nvarchar(160) NULL,
    CompletionYear smallint NULL,
    CONSTRAINT FK_EducationalQualifications_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
);
CREATE INDEX IX_EducationalQualifications_EmployeeId ON dbo.EducationalQualifications(EmployeeId);

CREATE TABLE dbo.EmploymentHistory
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EmploymentHistory PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    EmployerName nvarchar(200) NOT NULL,
    JobTitle nvarchar(160) NULL,
    EmploymentType nvarchar(24) NULL,
    WorkLocation nvarchar(200) NULL,
    WorkMode nvarchar(16) NULL,
    StartDate date NULL,
    EndDate date NULL,
    CurrentlyWorkingHere bit NOT NULL CONSTRAINT DF_EmploymentHistory_CurrentlyWorkingHere DEFAULT (0),
    SkillsAndTechnologiesJson nvarchar(max) NULL,
    Description nvarchar(2000) NULL,
    ProjectDescription nvarchar(2000) NULL,
    NoticePeriod nvarchar(32) NULL,
    ReasonForLeaving nvarchar(1000) NULL,
    CONSTRAINT CK_EmploymentHistory_Dates CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate),
    CONSTRAINT CK_EmploymentHistory_CurrentEndDate CHECK (CurrentlyWorkingHere = 0 OR EndDate IS NULL),
    CONSTRAINT FK_EmploymentHistory_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
);
CREATE INDEX IX_EmploymentHistory_EmployeeId ON dbo.EmploymentHistory(EmployeeId);

CREATE TABLE dbo.EmployeeEmergencyContacts
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeEmergencyContacts PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    ContactName nvarchar(160) NOT NULL,
    Relationship nvarchar(80) NULL,
    MobileNumber nvarchar(32) NOT NULL,
    CONSTRAINT FK_EmployeeEmergencyContacts_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
);
CREATE INDEX IX_EmployeeEmergencyContacts_EmployeeId ON dbo.EmployeeEmergencyContacts(EmployeeId);

CREATE TABLE dbo.Skills
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Skills PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    SkillsName nvarchar(100) NOT NULL,
    CONSTRAINT UQ_Skills_SkillsName UNIQUE (SkillsName)
);

CREATE TABLE dbo.EmployeeSkills
(
    EmployeeId uniqueidentifier NOT NULL,
    SkillId uniqueidentifier NOT NULL,
    Proficiency nvarchar(24) NULL,
    CONSTRAINT PK_EmployeeSkills PRIMARY KEY (EmployeeId, SkillId),
    CONSTRAINT FK_EmployeeSkills_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
    CONSTRAINT FK_EmployeeSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id)
);
CREATE INDEX IX_EmployeeSkills_SkillId ON dbo.EmployeeSkills(SkillId);

CREATE TABLE dbo.FileAttachments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_FileAttachments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    StorageKey nvarchar(512) NOT NULL,
    OriginalFileName nvarchar(255) NOT NULL,
    MediaType nvarchar(128) NOT NULL,
    ByteLength bigint NOT NULL,
    Sha256Hex char(64) NULL,
    UploadedByUserId uniqueidentifier NULL,
    UploadedAt datetimeoffset NOT NULL CONSTRAINT DF_FileAttachments_UploadedAt DEFAULT SYSUTCDATETIME(),
    MalwareScanStatus nvarchar(24) NOT NULL CONSTRAINT DF_FileAttachments_ScanStatus DEFAULT N'Pending',
    CONSTRAINT UQ_FileAttachments_StorageKey UNIQUE (StorageKey),
    CONSTRAINT CK_FileAttachments_ByteLength CHECK (ByteLength > 0),
    CONSTRAINT CK_FileAttachments_ScanStatus CHECK (MalwareScanStatus IN (N'Pending',N'Clean',N'Infected',N'Failed')),
    CONSTRAINT FK_FileAttachments_Uploader FOREIGN KEY (UploadedByUserId) REFERENCES dbo.AspNetUsers(Id)
);

CREATE TABLE dbo.ClientDocuments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientDocuments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ClientId uniqueidentifier NOT NULL,
    AttachmentId uniqueidentifier NOT NULL,
    DocumentType nvarchar(80) NOT NULL,
    VerificationStatus nvarchar(24) NOT NULL CONSTRAINT DF_ClientDocuments_Status DEFAULT N'Pending',
    VerifiedByUserId uniqueidentifier NULL,
    VerifiedAt datetimeoffset NULL,
    VerificationRemarks nvarchar(1000) NULL,
    CONSTRAINT UQ_ClientDocuments_Attachment UNIQUE (AttachmentId),
    CONSTRAINT CK_ClientDocuments_Status CHECK (VerificationStatus IN (N'Pending',N'Approved',N'Rejected',N'Superseded')),
    CONSTRAINT FK_ClientDocuments_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ClientDocuments_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id),
    CONSTRAINT FK_ClientDocuments_Verifier FOREIGN KEY (VerifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_ClientDocuments_ClientId ON dbo.ClientDocuments(ClientId);

CREATE TABLE dbo.ClientApprovalHistory
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientApprovalHistory PRIMARY KEY,
    ClientId uniqueidentifier NOT NULL,
    ActorUserId uniqueidentifier NULL,
    Action nvarchar(80) NOT NULL,
    Remarks nvarchar(2000) NULL,
    OccurredAt datetimeoffset NOT NULL CONSTRAINT DF_ClientApprovalHistory_OccurredAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ClientApprovalHistory_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ClientApprovalHistory_Actor FOREIGN KEY (ActorUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_ClientApprovalHistory_Client_OccurredAt
    ON dbo.ClientApprovalHistory(ClientId, OccurredAt);

CREATE TABLE dbo.EmployeeDocuments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeDocuments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    AttachmentId uniqueidentifier NOT NULL,
    DocumentType nvarchar(80) NOT NULL,
    VerificationStatus nvarchar(24) NOT NULL CONSTRAINT DF_EmployeeDocuments_Status DEFAULT N'Pending',
    VerifiedByUserId uniqueidentifier NULL,
    VerifiedAt datetimeoffset NULL,
    CONSTRAINT UQ_EmployeeDocuments_Attachment UNIQUE (AttachmentId),
    CONSTRAINT CK_EmployeeDocuments_Status CHECK (VerificationStatus IN (N'Pending',N'Approved',N'Rejected')),
    CONSTRAINT FK_EmployeeDocuments_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
    CONSTRAINT FK_EmployeeDocuments_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id),
    CONSTRAINT FK_EmployeeDocuments_Verifier FOREIGN KEY (VerifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_EmployeeDocuments_EmployeeId ON dbo.EmployeeDocuments(EmployeeId);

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

CREATE TABLE dbo.EmployeeProfileHistory
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeProfileHistory PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    ChangedByUserId uniqueidentifier NOT NULL,
    ChangedAt datetimeoffset NOT NULL CONSTRAINT DF_EmployeeProfileHistory_ChangedAt DEFAULT SYSUTCDATETIME(),
    ChangeSummary nvarchar(1000) NOT NULL,
    PreviousValues nvarchar(max) NULL,
    NewValues nvarchar(max) NULL,
    CONSTRAINT FK_EmployeeProfileHistory_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
    CONSTRAINT FK_EmployeeProfileHistory_Users FOREIGN KEY (ChangedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_EmployeeProfileHistory_Employee_ChangedAt ON dbo.EmployeeProfileHistory(EmployeeId, ChangedAt DESC);

CREATE TABLE dbo.JobPosts
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_JobPosts PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    JobTitle nvarchar(180) NOT NULL,
    Description nvarchar(max) NOT NULL,
    RequiredExperienceYears decimal(5,2) NULL,
    Location nvarchar(200) NOT NULL,
    DepartmentId uniqueidentifier NULL,
    DesignationId uniqueidentifier NULL,
    VacancyCount int NOT NULL,
    CompensationDescription nvarchar(250) NULL,
    EmploymentType nvarchar(40) NULL,
    RequiredJoiningDate date NULL,
    Status nvarchar(20) NOT NULL CONSTRAINT DF_JobPosts_Status DEFAULT N'Draft',
    PublishedAt datetimeoffset NULL,
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_JobPosts_CreatedAt DEFAULT SYSUTCDATETIME(),
    Version rowversion NOT NULL,
    CONSTRAINT CK_JobPosts_Vacancy CHECK (VacancyCount > 0),
    CONSTRAINT CK_JobPosts_Experience CHECK (RequiredExperienceYears IS NULL OR RequiredExperienceYears >= 0),
    CONSTRAINT CK_JobPosts_Status CHECK (Status IN (N'Draft',N'Published',N'Closed',N'Cancelled')),
    CONSTRAINT FK_JobPosts_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_JobPosts_Department FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id),
    CONSTRAINT FK_JobPosts_Designation FOREIGN KEY (DesignationId) REFERENCES dbo.Designations(Id)
);
CREATE INDEX IX_JobPosts_Status_PublishedAt ON dbo.JobPosts(Status, PublishedAt DESC);

CREATE TABLE dbo.JobPostSkills
(
    JobPostId uniqueidentifier NOT NULL,
    SkillId uniqueidentifier NOT NULL,
    CONSTRAINT PK_JobPostSkills PRIMARY KEY (JobPostId, SkillId),
    CONSTRAINT FK_JobPostSkills_JobPosts FOREIGN KEY (JobPostId) REFERENCES dbo.JobPosts(Id) ON DELETE CASCADE,
    CONSTRAINT FK_JobPostSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id)
);
CREATE INDEX IX_JobPostSkills_SkillId ON dbo.JobPostSkills(SkillId);

CREATE TABLE dbo.JobApplications
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_JobApplications PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    JobPostId uniqueidentifier NOT NULL,
    EmployeeId uniqueidentifier NOT NULL,
    Status nvarchar(32) NOT NULL CONSTRAINT DF_JobApplications_Status DEFAULT N'Applied',
    AppliedAt datetimeoffset NOT NULL CONSTRAINT DF_JobApplications_AppliedAt DEFAULT SYSUTCDATETIME(),
    ReviewedByUserId uniqueidentifier NULL,
    ReviewedAt datetimeoffset NULL,
    Notes nvarchar(1000) NULL,
    Version rowversion NOT NULL,
    CONSTRAINT UQ_JobApplications_Job_Employee UNIQUE (JobPostId, EmployeeId),
    CONSTRAINT CK_JobApplications_Status CHECK (Status IN (N'Applied',N'Under Review',N'Shortlisted',N'Interview Scheduled',N'Selected',N'Rejected',N'Joined')),
    CONSTRAINT FK_JobApplications_JobPosts FOREIGN KEY (JobPostId) REFERENCES dbo.JobPosts(Id),
    CONSTRAINT FK_JobApplications_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
    CONSTRAINT FK_JobApplications_Reviewer FOREIGN KEY (ReviewedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_JobApplications_Employee_AppliedAt ON dbo.JobApplications(EmployeeId, AppliedAt DESC);
CREATE INDEX IX_JobApplications_Job_Status ON dbo.JobApplications(JobPostId, Status);

CREATE TABLE dbo.ManpowerRequirements
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ManpowerRequirements PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ClientId uniqueidentifier NOT NULL,
    JobRole nvarchar(160) NOT NULL,
    Description nvarchar(2000) NULL,
    RequiredCount int NOT NULL,
    RequiredExperienceYears decimal(5,2) NULL,
    WorkLocation nvarchar(200) NOT NULL,
    JoiningDate date NULL,
    ShiftDetails nvarchar(200) NULL,
    Status nvarchar(24) NOT NULL CONSTRAINT DF_ManpowerRequirements_Status DEFAULT N'New',
    SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_ManpowerRequirements_SubmittedAt DEFAULT SYSUTCDATETIME(),
    ReviewedByUserId uniqueidentifier NULL,
    Version rowversion NOT NULL,
    CONSTRAINT CK_ManpowerRequirements_Count CHECK (RequiredCount > 0),
    CONSTRAINT CK_ManpowerRequirements_Experience CHECK (RequiredExperienceYears IS NULL OR RequiredExperienceYears >= 0),
    CONSTRAINT CK_ManpowerRequirements_Status CHECK (Status IN (N'New',N'Approved',N'In Progress',N'Partially Fulfilled',N'Fulfilled',N'Cancelled')),
    CONSTRAINT FK_ManpowerRequirements_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id),
    CONSTRAINT FK_ManpowerRequirements_Reviewer FOREIGN KEY (ReviewedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_ManpowerRequirements_Client_Status ON dbo.ManpowerRequirements(ClientId, Status, SubmittedAt DESC);

CREATE TABLE dbo.ManpowerRequirementSkills
(
    ManpowerRequirementId uniqueidentifier NOT NULL,
    SkillId uniqueidentifier NOT NULL,
    CONSTRAINT PK_ManpowerRequirementSkills PRIMARY KEY (ManpowerRequirementId, SkillId),
    CONSTRAINT FK_ManpowerRequirementSkills_Requirements FOREIGN KEY (ManpowerRequirementId) REFERENCES dbo.ManpowerRequirements(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ManpowerRequirementSkills_Skills FOREIGN KEY (SkillId) REFERENCES dbo.Skills(Id)
);
CREATE INDEX IX_ManpowerRequirementSkills_SkillId ON dbo.ManpowerRequirementSkills(SkillId);

CREATE TABLE dbo.ManpowerRequirementDocuments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ManpowerRequirementDocuments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ManpowerRequirementId uniqueidentifier NOT NULL,
    AttachmentId uniqueidentifier NOT NULL,
    CONSTRAINT UQ_ManpowerRequirementDocuments_Attachment UNIQUE (AttachmentId),
    CONSTRAINT FK_ManpowerRequirementDocuments_Requirements FOREIGN KEY (ManpowerRequirementId) REFERENCES dbo.ManpowerRequirements(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ManpowerRequirementDocuments_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id)
);
CREATE INDEX IX_ManpowerRequirementDocuments_RequirementId ON dbo.ManpowerRequirementDocuments(ManpowerRequirementId);

CREATE TABLE dbo.EmployeeAssignments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_EmployeeAssignments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ManpowerRequirementId uniqueidentifier NOT NULL,
    EmployeeId uniqueidentifier NOT NULL,
    AssignedAt datetimeoffset NOT NULL CONSTRAINT DF_EmployeeAssignments_AssignedAt DEFAULT SYSUTCDATETIME(),
    StartDate date NULL,
    EndDate date NULL,
    Status nvarchar(20) NOT NULL CONSTRAINT DF_EmployeeAssignments_Status DEFAULT N'Assigned',
    CONSTRAINT CK_EmployeeAssignments_Status CHECK (Status IN (N'Assigned',N'Active',N'Completed',N'Cancelled')),
    CONSTRAINT CK_EmployeeAssignments_Dates CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate),
    CONSTRAINT FK_EmployeeAssignments_Requirements FOREIGN KEY (ManpowerRequirementId) REFERENCES dbo.ManpowerRequirements(Id),
    CONSTRAINT FK_EmployeeAssignments_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id)
);
CREATE INDEX IX_EmployeeAssignments_Requirement_Status ON dbo.EmployeeAssignments(ManpowerRequirementId, Status);
CREATE INDEX IX_EmployeeAssignments_Employee_Status ON dbo.EmployeeAssignments(EmployeeId, Status);

CREATE TABLE dbo.BillingTaxRules
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_BillingTaxRules PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    Code nvarchar(32) NOT NULL,
    Name nvarchar(120) NOT NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL,
    StateTaxPercentage decimal(7,4) NOT NULL,
    IntegratedTaxPercentage decimal(7,4) NOT NULL,
    EffectiveFrom date NOT NULL,
    EffectiveTo date NULL,
    IsActive bit NOT NULL CONSTRAINT DF_BillingTaxRules_IsActive DEFAULT 1,
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_BillingTaxRules_CreatedAt DEFAULT SYSUTCDATETIME(),
    ModifiedByUserId uniqueidentifier NULL,
    ModifiedAt datetimeoffset NULL,
    Version rowversion NOT NULL,
    CONSTRAINT CK_BillingTaxRules_Rates CHECK (
        CentralTaxPercentage BETWEEN 0 AND 100 AND
        StateTaxPercentage BETWEEN 0 AND 100 AND
        IntegratedTaxPercentage BETWEEN 0 AND 100),
    CONSTRAINT CK_BillingTaxRules_Dates CHECK (EffectiveTo IS NULL OR EffectiveTo >= EffectiveFrom),
    CONSTRAINT FK_BillingTaxRules_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_BillingTaxRules_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE UNIQUE INDEX UX_BillingTaxRules_Code ON dbo.BillingTaxRules(Code);

CREATE TABLE dbo.BillingRecords
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_BillingRecords PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    BillingNumber nvarchar(40) NOT NULL,
    ClientId uniqueidentifier NOT NULL,
    ClientLocation nvarchar(500) NOT NULL,
    PlaceOfSupply nvarchar(100) NOT NULL,
    PeriodStart date NOT NULL,
    PeriodEnd date NOT NULL,
    BillingDate date NOT NULL,
    CurrencyCode char(3) NOT NULL CONSTRAINT DF_BillingRecords_Currency DEFAULT 'INR',
    ServiceDetails nvarchar(2000) NOT NULL,
    ServiceDescription nvarchar(2000) NOT NULL,
    DiscountType nvarchar(16) NOT NULL CONSTRAINT DF_BillingRecords_DiscountType DEFAULT N'Fixed',
    DiscountValue decimal(19,4) NOT NULL CONSTRAINT DF_BillingRecords_DiscountValue DEFAULT 0,
    Subtotal decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_Subtotal DEFAULT 0,
    DiscountAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_DiscountAmount DEFAULT 0,
    TaxAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_TaxAmount DEFAULT 0,
    GrandTotal decimal(19,2) NOT NULL CONSTRAINT DF_BillingRecords_GrandTotal DEFAULT 0,
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    SellerStateCodeSnapshot nvarchar(16) NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_BillingRecords_IntegratedTaxPercentage DEFAULT 0,
    Status nvarchar(32) NOT NULL CONSTRAINT DF_BillingRecords_Status DEFAULT N'Draft',
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_BillingRecords_CreatedAt DEFAULT SYSUTCDATETIME(),
    ModifiedByUserId uniqueidentifier NULL,
    ModifiedAt datetimeoffset NULL,
    IsActive bit NOT NULL CONSTRAINT DF_BillingRecords_IsActive DEFAULT 1,
    Version rowversion NOT NULL,
    CONSTRAINT CK_BillingRecords_Period CHECK (PeriodEnd >= PeriodStart),
    CONSTRAINT CK_BillingRecords_Discount CHECK (
        DiscountType IN (N'Percentage',N'Fixed') AND DiscountValue >= 0 AND
        (DiscountType <> N'Percentage' OR DiscountValue <= 100)),
    CONSTRAINT CK_BillingRecords_Amounts CHECK (
        Subtotal >= 0 AND DiscountAmount >= 0 AND DiscountAmount <= Subtotal AND
        TaxAmount >= 0 AND GrandTotal = Subtotal - DiscountAmount + TaxAmount),
    CONSTRAINT CK_BillingRecords_Status CHECK (
        Status IN (N'Draft',N'Submitted for Approval',N'Approved',N'Invoiced',N'Cancelled')),
    CONSTRAINT FK_BillingRecords_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id),
    CONSTRAINT FK_BillingRecords_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id),
    CONSTRAINT FK_BillingRecords_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_BillingRecords_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE UNIQUE INDEX UX_BillingRecords_BillingNumber ON dbo.BillingRecords(BillingNumber);
CREATE INDEX IX_BillingRecords_Client_Period ON dbo.BillingRecords(ClientId, PeriodStart DESC);

CREATE TABLE dbo.BillingDetails
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_BillingDetails PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    BillingRecordId uniqueidentifier NOT NULL,
    LineType nvarchar(16) NOT NULL,
    JobRole nvarchar(160) NULL,
    EmployeeCount int NULL,
    WorkingDays decimal(12,3) NULL,
    Description nvarchar(500) NOT NULL,
    SortOrder int NOT NULL CONSTRAINT DF_BillingDetails_SortOrder DEFAULT 0,
    Quantity decimal(12,3) NOT NULL,
    Unit nvarchar(32) NOT NULL,
    UnitRate decimal(19,4) NOT NULL,
    LineAmount decimal(19,2) NOT NULL,
    DiscountAmount decimal(19,2) NOT NULL CONSTRAINT DF_BillingDetails_Discount DEFAULT 0,
    TaxRate decimal(7,4) NOT NULL CONSTRAINT DF_BillingDetails_TaxRate DEFAULT 0,
    IsActive bit NOT NULL CONSTRAINT DF_BillingDetails_IsActive DEFAULT 1,
    IsDeleted bit NOT NULL CONSTRAINT DF_BillingDetails_IsDeleted DEFAULT 0,
    CONSTRAINT CK_BillingDetails_LineType CHECK (LineType IN (N'Manpower',N'Additional')),
    CONSTRAINT CK_BillingDetails_Quantity CHECK (Quantity > 0),
    CONSTRAINT CK_BillingDetails_WorkingDays CHECK (WorkingDays IS NULL OR WorkingDays > 0),
    CONSTRAINT CK_BillingDetails_Rate CHECK (
        UnitRate >= 0 AND LineAmount >= 0 AND DiscountAmount >= 0 AND TaxRate >= 0),
    CONSTRAINT FK_BillingDetails_BillingRecords FOREIGN KEY (BillingRecordId) REFERENCES dbo.BillingRecords(Id) ON DELETE CASCADE
);
CREATE INDEX IX_BillingDetails_BillingRecordId ON dbo.BillingDetails(BillingRecordId);

CREATE TABLE dbo.Invoices
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Invoices PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    InvoiceNumber nvarchar(40) NOT NULL,
    ClientId uniqueidentifier NOT NULL,
    BillingRecordId uniqueidentifier NULL,
    InvoiceDate date NOT NULL,
    DueDate date NOT NULL,
    PeriodStart date NOT NULL,
    PeriodEnd date NOT NULL,
    CurrencyCode char(3) NOT NULL CONSTRAINT DF_Invoices_Currency DEFAULT 'INR',
    ClientAddressSnapshot nvarchar(1000) NOT NULL,
    ClientGstNumberSnapshot nvarchar(64) NULL,
    PlaceOfSupply nvarchar(100) NOT NULL,
    InvoiceType nvarchar(100) NOT NULL,
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    SellerStateCodeSnapshot nvarchar(16) NULL,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_Invoices_IntegratedTaxPercentage DEFAULT 0,
    Subtotal decimal(19,2) NOT NULL,
    TaxTotal decimal(19,2) NOT NULL,
    DiscountTotal decimal(19,2) NOT NULL,
    TaxableAmount decimal(19,2) NOT NULL,
    CgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_CgstAmount DEFAULT 0,
    SgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_SgstAmount DEFAULT 0,
    IgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_Invoices_IgstAmount DEFAULT 0,
    TotalAmount decimal(19,2) NOT NULL,
    Status nvarchar(20) NOT NULL CONSTRAINT DF_Invoices_Status DEFAULT N'Draft',
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_Invoices_CreatedAt DEFAULT SYSUTCDATETIME(),
    ModifiedByUserId uniqueidentifier NULL,
    ModifiedAt datetimeoffset NULL,
    Version rowversion NOT NULL,
    CONSTRAINT UQ_Invoices_InvoiceNumber UNIQUE (InvoiceNumber),
    CONSTRAINT CK_Invoices_Dates CHECK (DueDate >= InvoiceDate AND PeriodEnd >= PeriodStart),
    CONSTRAINT CK_Invoices_Amounts CHECK (
        Subtotal >= 0 AND TaxTotal >= 0 AND DiscountTotal >= 0 AND
        DiscountTotal <= Subtotal AND TaxableAmount >= 0 AND
        TaxableAmount = Subtotal - DiscountTotal AND TotalAmount >= 0 AND
        TotalAmount = TaxableAmount + TaxTotal),
    CONSTRAINT CK_Invoices_Status CHECK (
        Status IN (N'Draft',N'Generated',N'Sent',N'Partially Paid',N'Paid',N'Overdue',N'Cancelled')),
    CONSTRAINT FK_Invoices_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id),
    CONSTRAINT FK_Invoices_BillingRecords FOREIGN KEY (BillingRecordId) REFERENCES dbo.BillingRecords(Id),
    CONSTRAINT FK_Invoices_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id),
    CONSTRAINT FK_Invoices_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Invoices_Modifier FOREIGN KEY (ModifiedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_Invoices_Client_Date ON dbo.Invoices(ClientId, InvoiceDate DESC);
CREATE INDEX IX_Invoices_Status_DueDate ON dbo.Invoices(Status, DueDate);
CREATE UNIQUE INDEX UX_Invoices_InvoiceNumber ON dbo.Invoices(InvoiceNumber);
CREATE UNIQUE INDEX UX_Invoices_ActiveBillingRecord
    ON dbo.Invoices(BillingRecordId)
    WHERE BillingRecordId IS NOT NULL AND Status <> N'Cancelled';

CREATE TABLE dbo.InvoiceDetails
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_InvoiceDetails PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    InvoiceId uniqueidentifier NOT NULL,
    ServiceName nvarchar(160) NOT NULL,
    Description nvarchar(500) NOT NULL,
    Quantity decimal(12,3) NOT NULL,
    Unit nvarchar(32) NOT NULL,
    SortOrder int NOT NULL CONSTRAINT DF_InvoiceDetails_SortOrder DEFAULT 0,
    UnitRate decimal(19,4) NOT NULL,
    DiscountAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_Discount DEFAULT 0,
    TaxRuleId uniqueidentifier NULL,
    TaxRuleNameSnapshot nvarchar(120) NULL,
    TaxRuleCodeSnapshot nvarchar(32) NULL,
    TaxRate decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_TaxRate DEFAULT 0,
    CentralTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_CentralTaxPercentage DEFAULT 0,
    StateTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_StateTaxPercentage DEFAULT 0,
    IntegratedTaxPercentage decimal(7,4) NOT NULL CONSTRAINT DF_InvoiceDetails_IntegratedTaxPercentage DEFAULT 0,
    LineSubtotal decimal(19,2) NOT NULL,
    LineTax decimal(19,2) NOT NULL,
    CgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_CgstAmount DEFAULT 0,
    SgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_SgstAmount DEFAULT 0,
    IgstAmount decimal(19,2) NOT NULL CONSTRAINT DF_InvoiceDetails_IgstAmount DEFAULT 0,
    LineTotal decimal(19,2) NOT NULL,
    CONSTRAINT CK_InvoiceDetails_Quantity CHECK (Quantity > 0),
    CONSTRAINT CK_InvoiceDetails_Amounts CHECK (
        UnitRate >= 0 AND DiscountAmount >= 0 AND LineSubtotal >= 0 AND
        LineTax >= 0 AND CgstAmount >= 0 AND SgstAmount >= 0 AND IgstAmount >= 0 AND
        LineTotal >= 0),
    CONSTRAINT FK_InvoiceDetails_Invoices FOREIGN KEY (InvoiceId) REFERENCES dbo.Invoices(Id) ON DELETE CASCADE,
    CONSTRAINT FK_InvoiceDetails_TaxRules FOREIGN KEY (TaxRuleId) REFERENCES dbo.BillingTaxRules(Id)
);
CREATE INDEX IX_InvoiceDetails_InvoiceId ON dbo.InvoiceDetails(InvoiceId);

CREATE TABLE dbo.Payments
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Payments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    InvoiceId uniqueidentifier NOT NULL,
    Amount decimal(19,2) NOT NULL,
    PaymentDate datetimeoffset NOT NULL,
    Method nvarchar(32) NULL,
    ReferenceNumber nvarchar(100) NULL,
    Notes nvarchar(500) NULL,
    RecordedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_Payments_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_Payments_Amount CHECK (Amount > 0),
    CONSTRAINT FK_Payments_Invoices FOREIGN KEY (InvoiceId) REFERENCES dbo.Invoices(Id),
    CONSTRAINT FK_Payments_Recorder FOREIGN KEY (RecordedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_Payments_Invoice_PaymentDate ON dbo.Payments(InvoiceId, PaymentDate DESC);

CREATE TABLE dbo.PostRecords
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_PostRecords PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ClientId uniqueidentifier NOT NULL,
    Title nvarchar(180) NOT NULL,
    Details nvarchar(2000) NULL,
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_PostRecords_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_PostRecords_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id),
    CONSTRAINT FK_PostRecords_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_PostRecords_Client_CreatedAt ON dbo.PostRecords(ClientId, CreatedAt DESC);

CREATE TABLE dbo.SafetySlips
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_SafetySlips PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    PostRecordId uniqueidentifier NOT NULL,
    EmployeeId uniqueidentifier NULL,
    SlipNumber nvarchar(40) NOT NULL,
    DocumentDate date NOT NULL,
    AttachmentId uniqueidentifier NULL,
    ApprovalStatus nvarchar(16) NOT NULL CONSTRAINT DF_SafetySlips_Status DEFAULT N'Pending',
    CreatedByUserId uniqueidentifier NOT NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_SafetySlips_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_SafetySlips_SlipNumber UNIQUE (SlipNumber),
    CONSTRAINT CK_SafetySlips_Status CHECK (ApprovalStatus IN (N'Pending',N'Approved',N'Rejected')),
    CONSTRAINT FK_SafetySlips_PostRecords FOREIGN KEY (PostRecordId) REFERENCES dbo.PostRecords(Id),
    CONSTRAINT FK_SafetySlips_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
    CONSTRAINT FK_SafetySlips_Attachments FOREIGN KEY (AttachmentId) REFERENCES dbo.FileAttachments(Id),
    CONSTRAINT FK_SafetySlips_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_SafetySlips_PostRecordId ON dbo.SafetySlips(PostRecordId);

CREATE TABLE dbo.PerformanceSheets
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_PerformanceSheets PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    EmployeeId uniqueidentifier NOT NULL,
    ClientId uniqueidentifier NULL,
    PeriodStart date NOT NULL,
    PeriodEnd date NOT NULL,
    Status nvarchar(16) NOT NULL CONSTRAINT DF_PerformanceSheets_Status DEFAULT N'Draft',
    ManagerComments nvarchar(2000) NULL,
    CreatedByUserId uniqueidentifier NOT NULL,
    ApprovedByUserId uniqueidentifier NULL,
    ApprovedAt datetimeoffset NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_PerformanceSheets_CreatedAt DEFAULT SYSUTCDATETIME(),
    Version rowversion NOT NULL,
    CONSTRAINT CK_PerformanceSheets_Period CHECK (PeriodEnd >= PeriodStart),
    CONSTRAINT CK_PerformanceSheets_Status CHECK (Status IN (N'Draft',N'Submitted',N'Approved',N'Rejected')),
    CONSTRAINT FK_PerformanceSheets_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id),
    CONSTRAINT FK_PerformanceSheets_Clients FOREIGN KEY (ClientId) REFERENCES dbo.Clients(Id),
    CONSTRAINT FK_PerformanceSheets_Creator FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_PerformanceSheets_Approver FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_PerformanceSheets_Employee_Period ON dbo.PerformanceSheets(EmployeeId, PeriodStart DESC);

CREATE TABLE dbo.PerformanceDetails
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_PerformanceDetails PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    PerformanceSheetId uniqueidentifier NOT NULL,
    ParameterName nvarchar(100) NOT NULL,
    Rating decimal(5,2) NOT NULL,
    Comments nvarchar(500) NULL,
    CONSTRAINT CK_PerformanceDetails_Rating CHECK (Rating >= 0),
    CONSTRAINT FK_PerformanceDetails_Sheets FOREIGN KEY (PerformanceSheetId) REFERENCES dbo.PerformanceSheets(Id) ON DELETE CASCADE
);
CREATE INDEX IX_PerformanceDetails_SheetId ON dbo.PerformanceDetails(PerformanceSheetId);

CREATE TABLE dbo.Referrals
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Referrals PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ReferrerUserId uniqueidentifier NOT NULL,
    Category nvarchar(32) NOT NULL,
    ReferredName nvarchar(160) NOT NULL,
    ReferredContact nvarchar(256) NULL,
    Details nvarchar(2000) NULL,
    Status nvarchar(20) NOT NULL CONSTRAINT DF_Referrals_Status DEFAULT N'Submitted',
    SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_Referrals_SubmittedAt DEFAULT SYSUTCDATETIME(),
    ReviewedByUserId uniqueidentifier NULL,
    ReviewedAt datetimeoffset NULL,
    Version rowversion NOT NULL,
    CONSTRAINT CK_Referrals_Category CHECK (Category IN (N'Water Bottle',N'Attendance',N'Man Power',N'Client',N'Digital Marketing')),
    CONSTRAINT CK_Referrals_Status CHECK (Status IN (N'Submitted',N'Under Review',N'Approved',N'Rejected',N'Reward Pending',N'Reward Paid')),
    CONSTRAINT FK_Referrals_Referrer FOREIGN KEY (ReferrerUserId) REFERENCES dbo.AspNetUsers(Id),
    CONSTRAINT FK_Referrals_Reviewer FOREIGN KEY (ReviewedByUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_Referrals_Referrer_SubmittedAt ON dbo.Referrals(ReferrerUserId, SubmittedAt DESC);
CREATE INDEX IX_Referrals_Status_SubmittedAt ON dbo.Referrals(Status, SubmittedAt DESC);

CREATE TABLE dbo.ReferralRewards
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_ReferralRewards PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ReferralId uniqueidentifier NOT NULL,
    Amount decimal(19,2) NOT NULL,
    CurrencyCode char(3) NOT NULL CONSTRAINT DF_ReferralRewards_Currency DEFAULT 'INR',
    Status nvarchar(16) NOT NULL CONSTRAINT DF_ReferralRewards_Status DEFAULT N'Pending',
    ApprovedByUserId uniqueidentifier NULL,
    ApprovedAt datetimeoffset NULL,
    PaidAt datetimeoffset NULL,
    PaymentReference nvarchar(100) NULL,
    CONSTRAINT UQ_ReferralRewards_Referral UNIQUE (ReferralId),
    CONSTRAINT CK_ReferralRewards_Amount CHECK (Amount >= 0),
    CONSTRAINT CK_ReferralRewards_Status CHECK (Status IN (N'Pending',N'Approved',N'Paid',N'Rejected')),
    CONSTRAINT FK_ReferralRewards_Referrals FOREIGN KEY (ReferralId) REFERENCES dbo.Referrals(Id),
    CONSTRAINT FK_ReferralRewards_Approver FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.AspNetUsers(Id)
);

CREATE TABLE dbo.Notifications
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_Notifications PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    UserId uniqueidentifier NOT NULL,
    Type nvarchar(64) NOT NULL,
    Title nvarchar(200) NOT NULL,
    Message nvarchar(1000) NOT NULL,
    TargetUrl nvarchar(500) NULL,
    CreatedAt datetimeoffset NOT NULL CONSTRAINT DF_Notifications_CreatedAt DEFAULT SYSUTCDATETIME(),
    ReadAt datetimeoffset NULL,
    CONSTRAINT FK_Notifications_Users FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE CASCADE
);
CREATE INDEX IX_Notifications_User_CreatedAt ON dbo.Notifications(UserId, CreatedAt DESC);
CREATE INDEX IX_Notifications_User_Unread ON dbo.Notifications(UserId, CreatedAt DESC) WHERE ReadAt IS NULL;

CREATE TABLE dbo.AuditLogs
(
    Id uniqueidentifier NOT NULL CONSTRAINT PK_AuditLogs PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    ActorUserId uniqueidentifier NULL,
    Action nvarchar(100) NOT NULL,
    EntityName nvarchar(128) NOT NULL,
    EntityId nvarchar(128) NOT NULL,
    OccurredAt datetimeoffset NOT NULL CONSTRAINT DF_AuditLogs_OccurredAt DEFAULT SYSUTCDATETIME(),
    CorrelationId nvarchar(64) NULL,
    Changes nvarchar(max) NULL,
    CONSTRAINT FK_AuditLogs_Actor FOREIGN KEY (ActorUserId) REFERENCES dbo.AspNetUsers(Id)
);
CREATE INDEX IX_AuditLogs_Entity_OccurredAt ON dbo.AuditLogs(EntityName, EntityId, OccurredAt DESC);
CREATE INDEX IX_AuditLogs_Actor_OccurredAt ON dbo.AuditLogs(ActorUserId, OccurredAt DESC);

COMMIT TRANSACTION;
