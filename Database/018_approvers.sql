IF OBJECT_ID(N'dbo.Approvers', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Approvers
    (
        ApproverId uniqueidentifier NOT NULL CONSTRAINT PK_Approvers PRIMARY KEY,
        ReviewerRoleManaged bit NOT NULL
            CONSTRAINT DF_Approvers_ReviewerRoleManaged DEFAULT (0),
        CONSTRAINT FK_Approvers_Employees
            FOREIGN KEY (ApproverId) REFERENCES dbo.Employees(Id)
    );
END;
GO
