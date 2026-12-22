/*
    Adds encrypted employee identity number storage.
    Apply after 001_initial_schema.sql when upgrading an existing database.
    Keep the ASP.NET Core Data Protection key ring persistent and access-controlled.
*/

IF COL_LENGTH('dbo.Employees', 'PanCiphertext') IS NULL
    ALTER TABLE dbo.Employees ADD PanCiphertext nvarchar(max) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'PanLastFour') IS NULL
    ALTER TABLE dbo.Employees ADD PanLastFour char(4) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'AadhaarCiphertext') IS NULL
    ALTER TABLE dbo.Employees ADD AadhaarCiphertext nvarchar(max) NULL;
GO

IF COL_LENGTH('dbo.Employees', 'AadhaarLastFour') IS NULL
    ALTER TABLE dbo.Employees ADD AadhaarLastFour char(4) NULL;
GO
