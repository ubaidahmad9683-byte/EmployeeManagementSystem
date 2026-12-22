/*
    Creates the company catalog and links employee work experiences to it.
    Apply after 010_employee_work_experiences.sql. Existing employer names
    are copied into Companies and linked without changing their text snapshot.
*/

SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.Companies', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Companies
    (
        Id uniqueidentifier NOT NULL
            CONSTRAINT PK_Companies PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        CompanyName nvarchar(200) NOT NULL,
        CONSTRAINT UQ_Companies_CompanyName UNIQUE (CompanyName)
    );
END;

GO

IF COL_LENGTH(N'dbo.EmployeeWorkExperiences', N'CompanyId') IS NULL
BEGIN
    ALTER TABLE dbo.EmployeeWorkExperiences
        ADD CompanyId uniqueidentifier NULL;
END;

GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

;WITH ExistingCompanyNames AS
(
    SELECT
        MIN(LTRIM(RTRIM(EmployerName))) AS CompanyName
    FROM dbo.EmployeeWorkExperiences
    WHERE NULLIF(LTRIM(RTRIM(EmployerName)), N'') IS NOT NULL
    GROUP BY LTRIM(RTRIM(EmployerName))
)
INSERT INTO dbo.Companies (Id, CompanyName)
SELECT NEWID(), existing.CompanyName
FROM ExistingCompanyNames existing
WHERE NOT EXISTS (
    SELECT 1
    FROM dbo.Companies company
    WHERE company.CompanyName = existing.CompanyName);

UPDATE experience
SET CompanyId = company.Id
FROM dbo.EmployeeWorkExperiences experience
INNER JOIN dbo.Companies company
    ON company.CompanyName = LTRIM(RTRIM(experience.EmployerName))
WHERE experience.CompanyId IS NULL
  AND NULLIF(LTRIM(RTRIM(experience.EmployerName)), N'') IS NOT NULL;

IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = N'FK_EmployeeWorkExperiences_Companies')
BEGIN
    ALTER TABLE dbo.EmployeeWorkExperiences
        ADD CONSTRAINT FK_EmployeeWorkExperiences_Companies
            FOREIGN KEY (CompanyId) REFERENCES dbo.Companies(Id);
END;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_EmployeeWorkExperiences_CompanyId'
      AND object_id = OBJECT_ID(N'dbo.EmployeeWorkExperiences'))
BEGIN
    CREATE INDEX IX_EmployeeWorkExperiences_CompanyId
        ON dbo.EmployeeWorkExperiences(CompanyId);
END;

COMMIT TRANSACTION;
