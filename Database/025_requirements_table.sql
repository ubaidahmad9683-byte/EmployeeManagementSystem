IF OBJECT_ID(N'dbo.Requirements', N'U') IS NULL
BEGIN
    IF OBJECT_ID(N'dbo.ClientEnquiryRequirements', N'U') IS NOT NULL
    BEGIN
        EXEC sp_rename N'dbo.ClientEnquiryRequirements', N'Requirements';
    END
    ELSE
    BEGIN
        CREATE TABLE dbo.Requirements (
            Id uniqueidentifier NOT NULL CONSTRAINT PK_Requirements PRIMARY KEY,
            ClientEnquiryId uniqueidentifier NOT NULL,
            Category nvarchar(40) NOT NULL,
            OtherCategory nvarchar(100) NULL,
            Quantity int NOT NULL,
            WorkingShift nvarchar(20) NOT NULL,
            WorkingHours int NOT NULL,
            SalaryRange nvarchar(40) NOT NULL,
            ExperienceRequirement nvarchar(40) NOT NULL,
            SubmittedAt datetimeoffset NOT NULL CONSTRAINT DF_Requirements_SubmittedAt DEFAULT SYSUTCDATETIME(),
            CONSTRAINT CK_Requirements_Quantity CHECK (Quantity > 0),
            CONSTRAINT FK_Requirements_ClientEnquiries
                FOREIGN KEY (ClientEnquiryId) REFERENCES dbo.ClientEnquiries(Id) ON DELETE CASCADE
        );
    END;
END;

IF OBJECT_ID(N'dbo.ClientEnquiryRequirements', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.Requirements', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.Requirements (
        Id, ClientEnquiryId, Category, OtherCategory, Quantity,
        WorkingShift, WorkingHours, SalaryRange, ExperienceRequirement, SubmittedAt)
    SELECT
        Id, ClientEnquiryId, Category, OtherCategory, Quantity,
        WorkingShift, WorkingHours, SalaryRange, ExperienceRequirement, SubmittedAt
    FROM dbo.ClientEnquiryRequirements AS oldRequirement
    WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.Requirements AS requirement
        WHERE requirement.Id = oldRequirement.Id);

    DROP TABLE dbo.ClientEnquiryRequirements;
END;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_Requirements_ClientEnquiryId'
      AND object_id = OBJECT_ID(N'dbo.Requirements'))
BEGIN
    CREATE INDEX IX_Requirements_ClientEnquiryId
        ON dbo.Requirements (ClientEnquiryId);
END;
