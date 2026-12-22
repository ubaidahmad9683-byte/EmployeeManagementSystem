IF OBJECT_ID(N'dbo.PublicEmployeeApplications', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PublicEmployeeApplications (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_PublicEmployeeApplications PRIMARY KEY,
        FullName nvarchar(160) NOT NULL,
        DateOfBirth date NOT NULL,
        Gender nvarchar(30) NOT NULL,
        ContactNumber nvarchar(32) NOT NULL,
        Email nvarchar(256) NOT NULL,
        Address nvarchar(500) NOT NULL,
        Qualification nvarchar(200) NOT NULL,
        ExperienceType nvarchar(20) NOT NULL,
        ExperienceYears int NULL,
        ExperienceMonths int NULL,
        RecentSalary decimal(12,2) NULL,
        ExpectedSalary decimal(12,2) NULL,
        ResumeFileName nvarchar(260) NULL,
        ResumeMediaType nvarchar(100) NULL,
        ResumeData varbinary(max) NULL,
        SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_PublicEmployeeApplications_SubmittedAt DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_PublicEmployeeApplications_SubmittedAt_Email
        ON dbo.PublicEmployeeApplications (SubmittedAt, Email);
END;

IF OBJECT_ID(N'dbo.PublicEmployeeApplicationInterests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PublicEmployeeApplicationInterests (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_PublicEmployeeApplicationInterests PRIMARY KEY,
        ApplicationId uniqueidentifier NOT NULL,
        InterestName nvarchar(100) NOT NULL,
        CONSTRAINT FK_PublicEmployeeApplicationInterests_Applications
            FOREIGN KEY (ApplicationId) REFERENCES dbo.PublicEmployeeApplications(Id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX UX_PublicEmployeeApplicationInterests_Application_Interest
        ON dbo.PublicEmployeeApplicationInterests (ApplicationId, InterestName);
END;

IF OBJECT_ID(N'dbo.PublicEmployeeApplicationLocations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PublicEmployeeApplicationLocations (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_PublicEmployeeApplicationLocations PRIMARY KEY,
        ApplicationId uniqueidentifier NOT NULL,
        LocationName nvarchar(160) NOT NULL,
        CONSTRAINT FK_PublicEmployeeApplicationLocations_Applications
            FOREIGN KEY (ApplicationId) REFERENCES dbo.PublicEmployeeApplications(Id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX UX_PublicEmployeeApplicationLocations_Application_Location
        ON dbo.PublicEmployeeApplicationLocations (ApplicationId, LocationName);
END;
