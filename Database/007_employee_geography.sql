/*
    Adds country, state, and district lookup tables for employee locations.
    Administrators populate the catalog through the geography API.
    Apply after 006_employee_crm_profile_fields.sql when upgrading an existing database.
*/

IF OBJECT_ID('dbo.Countries', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Countries
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Countries PRIMARY KEY,
        Name nvarchar(100) NOT NULL,
        CONSTRAINT UQ_Countries_Name UNIQUE (Name)
    );
END;
GO

IF OBJECT_ID('dbo.States', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.States
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_States PRIMARY KEY,
        CountryId uniqueidentifier NOT NULL,
        Name nvarchar(100) NOT NULL,
        CONSTRAINT UQ_States_Country_Name UNIQUE (CountryId, Name),
        CONSTRAINT FK_States_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id)
    );
END;
GO

IF OBJECT_ID('dbo.Districts', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Districts
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Districts PRIMARY KEY,
        StateId uniqueidentifier NOT NULL,
        Name nvarchar(100) NOT NULL,
        CONSTRAINT UQ_Districts_State_Name UNIQUE (StateId, Name),
        CONSTRAINT FK_Districts_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id)
    );
END;
GO

IF COL_LENGTH('dbo.Employees', 'CountryId') IS NULL
    ALTER TABLE dbo.Employees ADD CountryId uniqueidentifier NULL;
GO

IF COL_LENGTH('dbo.Employees', 'StateId') IS NULL
    ALTER TABLE dbo.Employees ADD StateId uniqueidentifier NULL;
GO

IF COL_LENGTH('dbo.Employees', 'DistrictId') IS NULL
    ALTER TABLE dbo.Employees ADD DistrictId uniqueidentifier NULL;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_Employees_Country'
      AND parent_object_id = OBJECT_ID('dbo.Employees'))
    ALTER TABLE dbo.Employees
        ADD CONSTRAINT FK_Employees_Country FOREIGN KEY (CountryId) REFERENCES dbo.Countries(Id);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_Employees_State'
      AND parent_object_id = OBJECT_ID('dbo.Employees'))
    ALTER TABLE dbo.Employees
        ADD CONSTRAINT FK_Employees_State FOREIGN KEY (StateId) REFERENCES dbo.States(Id);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_Employees_District'
      AND parent_object_id = OBJECT_ID('dbo.Employees'))
    ALTER TABLE dbo.Employees
        ADD CONSTRAINT FK_Employees_District FOREIGN KEY (DistrictId) REFERENCES dbo.Districts(Id);
GO
