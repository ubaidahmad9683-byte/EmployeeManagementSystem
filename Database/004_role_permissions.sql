/*
    Add normalized permission catalog and role grants to an existing database.
    Safe to run after the updated 001_initial_schema.sql as well.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Permissions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Permissions
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_Permissions PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        [Key] nvarchar(160) NOT NULL,
        Description nvarchar(500) NOT NULL,
        CONSTRAINT UQ_Permissions_Key UNIQUE ([Key])
    );
END;

IF OBJECT_ID(N'dbo.RolePermissions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RolePermissions
    (
        RoleId uniqueidentifier NOT NULL,
        PermissionId uniqueidentifier NOT NULL,
        [Grant] nvarchar(80) NOT NULL CONSTRAINT DF_RolePermissions_Grant DEFAULT N'No',
        UpdatedAt datetimeoffset NOT NULL CONSTRAINT DF_RolePermissions_UpdatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedByUserId uniqueidentifier NULL,
        CONSTRAINT PK_RolePermissions PRIMARY KEY (RoleId, PermissionId),
        CONSTRAINT CK_RolePermissions_Grant CHECK ([Grant] IN
            (N'No',N'Yes',N'Own',N'Limited',N'Before approval',N'Request',N'Request changes',
             N'Correction request',N'Own employees',N'Assigned',N'Before review',N'Request correction')),
        CONSTRAINT FK_RolePermissions_Role FOREIGN KEY (RoleId) REFERENCES dbo.AspNetRoles(Id) ON DELETE CASCADE,
        CONSTRAINT FK_RolePermissions_Permission FOREIGN KEY (PermissionId) REFERENCES dbo.Permissions(Id) ON DELETE CASCADE,
        CONSTRAINT FK_RolePermissions_UpdatedBy FOREIGN KEY (UpdatedByUserId) REFERENCES dbo.AspNetUsers(Id)
    );
    CREATE INDEX IX_RolePermissions_PermissionId ON dbo.RolePermissions(PermissionId);
END;

COMMIT TRANSACTION;
