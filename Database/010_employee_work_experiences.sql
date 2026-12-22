/*
    Creates a dedicated employee work-experience table and copies existing
    EmploymentHistory rows without removing the legacy table.
    Apply after 009_employee_catalogs.sql.
*/

IF OBJECT_ID('dbo.EmployeeWorkExperiences', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeWorkExperiences
    (
        Id uniqueidentifier NOT NULL
            CONSTRAINT PK_EmployeeWorkExperiences PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        EmployeeId uniqueidentifier NOT NULL,
        EmployerName nvarchar(200) NOT NULL,
        JobTitle nvarchar(160) NULL,
        EmploymentType nvarchar(24) NULL,
        WorkLocation nvarchar(200) NULL,
        WorkMode nvarchar(16) NULL,
        StartDate date NULL,
        EndDate date NULL,
        CurrentlyWorkingHere bit NOT NULL
            CONSTRAINT DF_EmployeeWorkExperiences_CurrentlyWorkingHere DEFAULT (0),
        SkillsAndTechnologiesJson nvarchar(max) NULL,
        Description nvarchar(2000) NULL,
        ProjectDescription nvarchar(2000) NULL,
        NoticePeriod nvarchar(32) NULL,
        ReasonForLeaving nvarchar(1000) NULL,
        CONSTRAINT CK_EmployeeWorkExperiences_Dates
            CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate),
        CONSTRAINT CK_EmployeeWorkExperiences_CurrentEndDate
            CHECK (CurrentlyWorkingHere = 0 OR EndDate IS NULL),
        CONSTRAINT FK_EmployeeWorkExperiences_Employees
            FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
    );
END;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IX_EmployeeWorkExperiences_EmployeeId'
      AND object_id = OBJECT_ID('dbo.EmployeeWorkExperiences'))
    CREATE INDEX IX_EmployeeWorkExperiences_EmployeeId
        ON dbo.EmployeeWorkExperiences(EmployeeId);
GO

IF OBJECT_ID('dbo.EmploymentHistory', 'U') IS NOT NULL
   AND OBJECT_ID('dbo.EmployeeWorkExperiences', 'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.EmployeeWorkExperiences
    (
        Id,
        EmployeeId,
        EmployerName,
        JobTitle,
        EmploymentType,
        WorkLocation,
        WorkMode,
        StartDate,
        EndDate,
        CurrentlyWorkingHere,
        SkillsAndTechnologiesJson,
        Description,
        ProjectDescription,
        NoticePeriod,
        ReasonForLeaving
    )
    SELECT
        history.Id,
        history.EmployeeId,
        history.EmployerName,
        history.JobTitle,
        history.EmploymentType,
        history.WorkLocation,
        history.WorkMode,
        history.StartDate,
        history.EndDate,
        history.CurrentlyWorkingHere,
        history.SkillsAndTechnologiesJson,
        history.Description,
        history.ProjectDescription,
        history.NoticePeriod,
        history.ReasonForLeaving
    FROM dbo.EmploymentHistory AS history
    WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.EmployeeWorkExperiences AS experience
        WHERE experience.Id = history.Id);
END;
GO
