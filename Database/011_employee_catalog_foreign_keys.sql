/*
    Normalizes employee designation, department, and qualification values to
    catalog foreign keys. Existing text values are preserved in the catalogs
    and mapped before the legacy employee columns are removed.
    Apply after 010_employee_work_experiences.sql.
*/

SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID('dbo.Employees', 'U') IS NULL
    THROW 50001, 'Employees must exist before applying employee catalog foreign keys.', 1;

IF OBJECT_ID('dbo.Designations', 'U') IS NULL
   OR OBJECT_ID('dbo.Departments', 'U') IS NULL
   OR OBJECT_ID('dbo.Qualifications', 'U') IS NULL
    THROW 50002, 'Apply 009_employee_catalogs.sql before this migration.', 1;

IF COL_LENGTH('dbo.Employees', 'DesignationId') IS NULL
    ALTER TABLE dbo.Employees ADD DesignationId uniqueidentifier NULL;
IF COL_LENGTH('dbo.Employees', 'DepartmentId') IS NULL
    ALTER TABLE dbo.Employees ADD DepartmentId uniqueidentifier NULL;
IF COL_LENGTH('dbo.Employees', 'QualificationId') IS NULL
    ALTER TABLE dbo.Employees ADD QualificationId uniqueidentifier NULL;

IF COL_LENGTH('dbo.Employees', 'Designation') IS NOT NULL
    EXEC sys.sp_executesql N'
        ;WITH ExistingValues AS
        (
            SELECT DISTINCT LTRIM(RTRIM(Designation)) AS Name
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(Designation)), N'''') IS NOT NULL
        )
        INSERT INTO dbo.Designations (Id, Name)
        SELECT NEWID(), source.Name
        FROM ExistingValues AS source
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.Designations AS item WHERE item.Name = source.Name);

        UPDATE employee
        SET DesignationId = item.Id
        FROM dbo.Employees AS employee
        INNER JOIN dbo.Designations AS item
            ON item.Name = LTRIM(RTRIM(employee.Designation))
        WHERE employee.DesignationId IS NULL
          AND NULLIF(LTRIM(RTRIM(employee.Designation)), N'''') IS NOT NULL;

        IF EXISTS (
            SELECT 1
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(Designation)), N'''') IS NOT NULL
              AND DesignationId IS NULL)
            THROW 50003, ''Could not map every employee designation to a catalog entry.'', 1;
    ';

IF COL_LENGTH('dbo.Employees', 'Department') IS NOT NULL
    EXEC sys.sp_executesql N'
        ;WITH ExistingValues AS
        (
            SELECT DISTINCT LTRIM(RTRIM(Department)) AS Name
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(Department)), N'''') IS NOT NULL
        )
        INSERT INTO dbo.Departments (Id, Name)
        SELECT NEWID(), source.Name
        FROM ExistingValues AS source
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.Departments AS item WHERE item.Name = source.Name);

        UPDATE employee
        SET DepartmentId = item.Id
        FROM dbo.Employees AS employee
        INNER JOIN dbo.Departments AS item
            ON item.Name = LTRIM(RTRIM(employee.Department))
        WHERE employee.DepartmentId IS NULL
          AND NULLIF(LTRIM(RTRIM(employee.Department)), N'''') IS NOT NULL;

        IF EXISTS (
            SELECT 1
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(Department)), N'''') IS NOT NULL
              AND DepartmentId IS NULL)
            THROW 50004, ''Could not map every employee department to a catalog entry.'', 1;
    ';

IF COL_LENGTH('dbo.Employees', 'HighestQualification') IS NOT NULL
    EXEC sys.sp_executesql N'
        ;WITH ExistingValues AS
        (
            SELECT DISTINCT LTRIM(RTRIM(HighestQualification)) AS Name
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(HighestQualification)), N'''') IS NOT NULL
        )
        INSERT INTO dbo.Qualifications (Id, Name)
        SELECT NEWID(), source.Name
        FROM ExistingValues AS source
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.Qualifications AS item WHERE item.Name = source.Name);

        UPDATE employee
        SET QualificationId = item.Id
        FROM dbo.Employees AS employee
        INNER JOIN dbo.Qualifications AS item
            ON item.Name = LTRIM(RTRIM(employee.HighestQualification))
        WHERE employee.QualificationId IS NULL
          AND NULLIF(LTRIM(RTRIM(employee.HighestQualification)), N'''') IS NOT NULL;

        IF EXISTS (
            SELECT 1
            FROM dbo.Employees
            WHERE NULLIF(LTRIM(RTRIM(HighestQualification)), N'''') IS NOT NULL
              AND QualificationId IS NULL)
            THROW 50005, ''Could not map every employee qualification to a catalog entry.'', 1;
    ';

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Employees_Designations_DesignationId')
    ALTER TABLE dbo.Employees WITH CHECK
        ADD CONSTRAINT FK_Employees_Designations_DesignationId
            FOREIGN KEY (DesignationId) REFERENCES dbo.Designations(Id);
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Employees_Departments_DepartmentId')
    ALTER TABLE dbo.Employees WITH CHECK
        ADD CONSTRAINT FK_Employees_Departments_DepartmentId
            FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id);
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Employees_Qualifications_QualificationId')
    ALTER TABLE dbo.Employees WITH CHECK
        ADD CONSTRAINT FK_Employees_Qualifications_QualificationId
            FOREIGN KEY (QualificationId) REFERENCES dbo.Qualifications(Id);

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Employees_DesignationId'
      AND object_id = OBJECT_ID('dbo.Employees'))
    CREATE INDEX IX_Employees_DesignationId ON dbo.Employees(DesignationId);
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Employees_DepartmentId'
      AND object_id = OBJECT_ID('dbo.Employees'))
    CREATE INDEX IX_Employees_DepartmentId ON dbo.Employees(DepartmentId);
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Employees_QualificationId'
      AND object_id = OBJECT_ID('dbo.Employees'))
    CREATE INDEX IX_Employees_QualificationId ON dbo.Employees(QualificationId);

IF COL_LENGTH('dbo.Employees', 'Designation') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN Designation;';
IF COL_LENGTH('dbo.Employees', 'Department') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN Department;';
IF COL_LENGTH('dbo.Employees', 'HighestQualification') IS NOT NULL
    EXEC sys.sp_executesql N'ALTER TABLE dbo.Employees DROP COLUMN HighestQualification;';

COMMIT TRANSACTION;
GO
