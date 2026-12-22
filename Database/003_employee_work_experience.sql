/*
    Adds work-experience details to existing employee employment history.
    Apply after 001_initial_schema.sql when upgrading an existing database.
*/

IF COL_LENGTH('dbo.EmploymentHistory', 'EmploymentType') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD EmploymentType nvarchar(24) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'WorkLocation') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD WorkLocation nvarchar(200) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'WorkMode') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD WorkMode nvarchar(16) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'CurrentlyWorkingHere') IS NULL
    ALTER TABLE dbo.EmploymentHistory
        ADD CurrentlyWorkingHere bit NOT NULL
            CONSTRAINT DF_EmploymentHistory_CurrentlyWorkingHere DEFAULT (0);
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'SkillsAndTechnologiesJson') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD SkillsAndTechnologiesJson nvarchar(max) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'ProjectDescription') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD ProjectDescription nvarchar(2000) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'NoticePeriod') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD NoticePeriod nvarchar(32) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'ReasonForLeaving') IS NULL
    ALTER TABLE dbo.EmploymentHistory ADD ReasonForLeaving nvarchar(1000) NULL;
GO

IF COL_LENGTH('dbo.EmploymentHistory', 'Description') IS NOT NULL
    ALTER TABLE dbo.EmploymentHistory ALTER COLUMN Description nvarchar(2000) NULL;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = 'CK_EmploymentHistory_CurrentEndDate'
      AND parent_object_id = OBJECT_ID('dbo.EmploymentHistory'))
    ALTER TABLE dbo.EmploymentHistory
        ADD CONSTRAINT CK_EmploymentHistory_CurrentEndDate
            CHECK (CurrentlyWorkingHere = 0 OR EndDate IS NULL);
GO
