/*
    Moves encrypted PAN and Aadhaar values into separate one-to-one tables.
    Apply after 002_employee_identity_encryption.sql.
    Keep the ASP.NET Core Data Protection key ring persistent and access-controlled.
*/

IF OBJECT_ID(N'dbo.Employees', N'U') IS NULL
BEGIN
    ;THROW 51000, N'dbo.Employees must exist before applying this upgrade.', 1;
END;
GO

IF OBJECT_ID(N'dbo.EmployeePanCards', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeePanCards
    (
        EmployeeId uniqueidentifier NOT NULL,
        EncryptedNumber nvarchar(max) NULL,
        LastFour char(4) NULL,
        CONSTRAINT PK_EmployeePanCards PRIMARY KEY (EmployeeId),
        CONSTRAINT FK_EmployeePanCards_Employees FOREIGN KEY (EmployeeId)
            REFERENCES dbo.Employees (Id) ON DELETE CASCADE
    );
END;
GO

IF OBJECT_ID(N'dbo.EmployeeAadhaarCards', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeAadhaarCards
    (
        EmployeeId uniqueidentifier NOT NULL,
        EncryptedNumber nvarchar(max) NULL,
        LastFour char(4) NULL,
        CONSTRAINT PK_EmployeeAadhaarCards PRIMARY KEY (EmployeeId),
        CONSTRAINT FK_EmployeeAadhaarCards_Employees FOREIGN KEY (EmployeeId)
            REFERENCES dbo.Employees (Id) ON DELETE CASCADE
    );
END;
GO

IF COL_LENGTH(N'dbo.Employees', N'PanCiphertext') IS NOT NULL
   AND COL_LENGTH(N'dbo.Employees', N'PanLastFour') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        INSERT INTO dbo.EmployeePanCards (EmployeeId, EncryptedNumber, LastFour)
        SELECT employee.Id, employee.PanCiphertext, employee.PanLastFour
        FROM dbo.Employees AS employee
        WHERE (employee.PanCiphertext IS NOT NULL
            OR employee.PanLastFour IS NOT NULL)
          AND NOT EXISTS
          (
              SELECT 1
              FROM dbo.EmployeePanCards AS pan
              WHERE pan.EmployeeId = employee.Id
          );';
END;
GO

IF COL_LENGTH(N'dbo.Employees', N'AadhaarCiphertext') IS NOT NULL
   AND COL_LENGTH(N'dbo.Employees', N'AadhaarLastFour') IS NOT NULL
BEGIN
    EXEC sys.sp_executesql N'
        INSERT INTO dbo.EmployeeAadhaarCards (EmployeeId, EncryptedNumber, LastFour)
        SELECT employee.Id, employee.AadhaarCiphertext, employee.AadhaarLastFour
        FROM dbo.Employees AS employee
        WHERE (employee.AadhaarCiphertext IS NOT NULL
            OR employee.AadhaarLastFour IS NOT NULL)
          AND NOT EXISTS
          (
              SELECT 1
              FROM dbo.EmployeeAadhaarCards AS aadhaar
              WHERE aadhaar.EmployeeId = employee.Id
          );';
END;
GO

IF COL_LENGTH(N'dbo.Employees', N'PanCiphertext') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN PanCiphertext;';
GO

IF COL_LENGTH(N'dbo.Employees', N'PanLastFour') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN PanLastFour;';
GO

IF COL_LENGTH(N'dbo.Employees', N'AadhaarCiphertext') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN AadhaarCiphertext;';
GO

IF COL_LENGTH(N'dbo.Employees', N'AadhaarLastFour') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN AadhaarLastFour;';
GO
