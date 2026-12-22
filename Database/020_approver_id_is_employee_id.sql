IF OBJECT_ID(N'dbo.Approvers', N'U') IS NULL
BEGIN
    THROW 51000, 'The Approvers table must exist before applying this update.', 1;
END;
GO

IF COL_LENGTH(N'dbo.Approvers', N'EmployeeId') IS NOT NULL
BEGIN
    IF EXISTS
    (
        SELECT 1
        FROM sys.foreign_keys
        WHERE referenced_object_id = OBJECT_ID(N'dbo.Approvers')
    )
    BEGIN
        THROW 51001, 'Approver rows are referenced by another table and cannot be re-keyed automatically.', 1;
    END;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS
        (
            SELECT 1 FROM sys.foreign_keys
            WHERE parent_object_id = OBJECT_ID(N'dbo.Approvers')
              AND name = N'FK_Approvers_Employees'
        )
        BEGIN
            ALTER TABLE dbo.Approvers DROP CONSTRAINT FK_Approvers_Employees;
        END;

        IF EXISTS
        (
            SELECT 1 FROM sys.key_constraints
            WHERE parent_object_id = OBJECT_ID(N'dbo.Approvers')
              AND name = N'UQ_Approvers_EmployeeId'
        )
        BEGIN
            ALTER TABLE dbo.Approvers DROP CONSTRAINT UQ_Approvers_EmployeeId;
        END;

        UPDATE dbo.Approvers SET ApproverId = NEWID();
        UPDATE dbo.Approvers SET ApproverId = EmployeeId;

        ALTER TABLE dbo.Approvers DROP COLUMN EmployeeId;
        ALTER TABLE dbo.Approvers
            ADD CONSTRAINT FK_Approvers_Employees
                FOREIGN KEY (ApproverId) REFERENCES dbo.Employees(Id);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
        BEGIN
            ROLLBACK TRANSACTION;
        END;
        THROW;
    END CATCH;
END;
GO
