/*
    Allows staff-created employee records without linked user accounts while
    keeping each non-null employee UserId unique.
    Apply after 007_employee_geography.sql when upgrading an existing database.
*/

IF EXISTS (
    SELECT 1
    FROM sys.key_constraints
    WHERE name = 'UQ_Employees_UserId'
      AND parent_object_id = OBJECT_ID('dbo.Employees'))
    ALTER TABLE dbo.Employees DROP CONSTRAINT UQ_Employees_UserId;
GO

IF EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('dbo.Employees')
      AND name = 'UQ_Employees_UserId'
      AND filter_definition IS NULL)
    DROP INDEX UQ_Employees_UserId ON dbo.Employees;
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('dbo.Employees')
      AND name = 'UQ_Employees_UserId')
    CREATE UNIQUE INDEX UQ_Employees_UserId
        ON dbo.Employees(UserId)
        WHERE UserId IS NOT NULL;
GO
