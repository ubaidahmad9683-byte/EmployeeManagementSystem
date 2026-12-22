IF COL_LENGTH(N'dbo.Approvers', N'ReviewerRoleManaged') IS NULL
BEGIN
    ALTER TABLE dbo.Approvers
        ADD ReviewerRoleManaged bit NOT NULL
            CONSTRAINT DF_Approvers_ReviewerRoleManaged DEFAULT (0);
END;
GO
