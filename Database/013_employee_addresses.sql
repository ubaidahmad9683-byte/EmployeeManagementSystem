/*
    Adds structured permanent and present employee addresses.
    Existing employee address text is copied to AddressLine1; country, state,
    district, and city values are reused from the existing employee geography fields.
*/

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.PermanentAddress', N'U') IS NULL
BEGIN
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
END;

IF OBJECT_ID(N'dbo.PresentAddress', N'U') IS NULL
BEGIN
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
END;

IF COL_LENGTH(N'dbo.Employees', N'PermanentAddress') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        INSERT INTO dbo.PermanentAddress
        (
            EmployeeId, AddressLine1, CountryId, StateId, City, DistrictId
        )
        SELECT
            employee.Id,
            LEFT(LTRIM(RTRIM(employee.PermanentAddress)), 500),
            employee.CountryId,
            employee.StateId,
            employee.CityLocation,
            employee.DistrictId
        FROM dbo.Employees employee
        WHERE NULLIF(LTRIM(RTRIM(employee.PermanentAddress)), N'''') IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM dbo.PermanentAddress address
              WHERE address.EmployeeId = employee.Id);';
END;

IF COL_LENGTH(N'dbo.Employees', N'CurrentAddress') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        INSERT INTO dbo.PresentAddress
        (
            EmployeeId, AddressLine1, CountryId, StateId, City, DistrictId, IsSameAsPermanent
        )
        SELECT
            employee.Id,
            LEFT(LTRIM(RTRIM(employee.CurrentAddress)), 500),
            employee.CountryId,
            employee.StateId,
            employee.CityLocation,
            employee.DistrictId,
            0
        FROM dbo.Employees employee
        WHERE NULLIF(LTRIM(RTRIM(employee.CurrentAddress)), N'''') IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM dbo.PresentAddress address
              WHERE address.EmployeeId = employee.Id);';
END;

COMMIT TRANSACTION;
