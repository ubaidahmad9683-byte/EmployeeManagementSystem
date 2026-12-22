IF OBJECT_ID(N'dbo.ClientEnquiries', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ClientEnquiries (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientEnquiries PRIMARY KEY,
        CompanyType nvarchar(40) NOT NULL,
        OtherCompanyType nvarchar(100) NULL,
        CompanyName nvarchar(200) NOT NULL,
        Location nvarchar(200) NOT NULL,
        ContactPersonName nvarchar(160) NOT NULL,
        ContactPersonPosition nvarchar(120) NOT NULL,
        ContactNumber nvarchar(32) NOT NULL,
        Email nvarchar(256) NOT NULL,
        RequirementAvailable bit NOT NULL,
        SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_ClientEnquiries_SubmittedAt DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_ClientEnquiries_SubmittedAt_CompanyName
        ON dbo.ClientEnquiries (SubmittedAt, CompanyName);
END;

IF OBJECT_ID(N'dbo.Requirements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Requirements (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_ClientEnquiryRequirements PRIMARY KEY,
        ClientEnquiryId uniqueidentifier NOT NULL,
        Category nvarchar(40) NOT NULL,
        OtherCategory nvarchar(100) NULL,
        Quantity int NOT NULL,
        WorkingShift nvarchar(20) NOT NULL,
        WorkingHours int NOT NULL,
        SalaryRange nvarchar(40) NOT NULL,
        ExperienceRequirement nvarchar(40) NOT NULL,
        SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_ClientEnquiryRequirements_SubmittedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_ClientEnquiryRequirements_Quantity CHECK (Quantity > 0),
        CONSTRAINT FK_ClientEnquiryRequirements_ClientEnquiries
            FOREIGN KEY (ClientEnquiryId) REFERENCES dbo.ClientEnquiries(Id) ON DELETE CASCADE
    );
END;
