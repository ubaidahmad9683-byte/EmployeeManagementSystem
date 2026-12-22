/*
    Adds employee CRM profile fields and records who created each employee.
    Apply after 005_client_billing_read_permission.sql when upgrading an existing database.
*/

IF COL_LENGTH('dbo.Employees', 'CityLocation') IS NULL
    ALTER TABLE dbo.Employees ADD CityLocation nvarchar(160) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'HighestQualification') IS NULL
    ALTER TABLE dbo.Employees ADD HighestQualification nvarchar(160) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'Skills') IS NULL
    ALTER TABLE dbo.Employees ADD Skills nvarchar(1000) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'Designation') IS NULL
    ALTER TABLE dbo.Employees ADD Designation nvarchar(160) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'Department') IS NULL
    ALTER TABLE dbo.Employees ADD Department nvarchar(160) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'EmployeeSource') IS NULL
    ALTER TABLE dbo.Employees ADD EmployeeSource nvarchar(100) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'CreatedByUserId') IS NULL
    ALTER TABLE dbo.Employees ADD CreatedByUserId uniqueidentifier NULL;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = 'FK_Employees_CreatedByUser'
      AND parent_object_id = OBJECT_ID('dbo.Employees'))
    ALTER TABLE dbo.Employees
        ADD CONSTRAINT FK_Employees_CreatedByUser
            FOREIGN KEY (CreatedByUserId) REFERENCES dbo.AspNetUsers(Id);
GO
