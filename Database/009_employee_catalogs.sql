/*
    Adds employee designation, department, and qualification catalogs.
    Existing employee text values are copied into the catalogs so current
    profile values remain available in the dropdowns.
    Apply after 008_employee_user_link_unique_filter.sql when upgrading.
*/

IF OBJECT_ID('dbo.Designations', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Designations
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Designations PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        Name nvarchar(160) NOT NULL,
        CONSTRAINT UQ_Designations_Name UNIQUE (Name)
    );
END;
GO

IF OBJECT_ID('dbo.Departments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Departments
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Departments PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        Name nvarchar(160) NOT NULL,
        CONSTRAINT UQ_Departments_Name UNIQUE (Name)
    );
END;
GO

IF OBJECT_ID('dbo.Qualifications', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.Qualifications
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Qualifications PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        Name nvarchar(160) NOT NULL,
        CONSTRAINT UQ_Qualifications_Name UNIQUE (Name)
    );
END;
GO

IF OBJECT_ID('dbo.Employees', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.Employees', 'Designation') IS NOT NULL
BEGIN
    ;WITH ExistingDesignations AS
    (
        SELECT DISTINCT LTRIM(RTRIM(Designation)) AS Name
        FROM dbo.Employees
        WHERE NULLIF(LTRIM(RTRIM(Designation)), N'') IS NOT NULL
    )
    INSERT INTO dbo.Designations (Id, Name)
    SELECT NEWID(), source.Name
    FROM ExistingDesignations AS source
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.Designations AS item WHERE item.Name = source.Name);
END;
GO

IF OBJECT_ID('dbo.Employees', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.Employees', 'Department') IS NOT NULL
BEGIN
    ;WITH ExistingDepartments AS
    (
        SELECT DISTINCT LTRIM(RTRIM(Department)) AS Name
        FROM dbo.Employees
        WHERE NULLIF(LTRIM(RTRIM(Department)), N'') IS NOT NULL
    )
    INSERT INTO dbo.Departments (Id, Name)
    SELECT NEWID(), source.Name
    FROM ExistingDepartments AS source
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.Departments AS item WHERE item.Name = source.Name);
END;
GO

IF OBJECT_ID('dbo.Employees', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.Employees', 'HighestQualification') IS NOT NULL
BEGIN
    ;WITH ExistingQualifications AS
    (
        SELECT DISTINCT LTRIM(RTRIM(HighestQualification)) AS Name
        FROM dbo.Employees
        WHERE NULLIF(LTRIM(RTRIM(HighestQualification)), N'') IS NOT NULL
    )
    INSERT INTO dbo.Qualifications (Id, Name)
    SELECT NEWID(), source.Name
    FROM ExistingQualifications AS source
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.Qualifications AS item WHERE item.Name = source.Name);
END;
GO
