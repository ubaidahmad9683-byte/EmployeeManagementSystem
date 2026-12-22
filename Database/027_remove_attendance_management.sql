-- Destructive cleanup for the removed attendance feature.
-- Back up the database before running: this permanently deletes attendance records and correction requests.
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Permissions', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.RolePermissions', N'U') IS NOT NULL
BEGIN
    DELETE rolePermission
    FROM dbo.RolePermissions AS rolePermission
    INNER JOIN dbo.Permissions AS p ON p.Id = rolePermission.PermissionId
    WHERE p.[Key] LIKE N'%Attendance%';

    DELETE FROM dbo.Permissions
    WHERE [Key] LIKE N'%Attendance%';
END;

IF OBJECT_ID(N'dbo.AttendanceCorrections', N'U') IS NOT NULL
    DROP TABLE dbo.AttendanceCorrections;

IF OBJECT_ID(N'dbo.Attendance', N'U') IS NOT NULL
    DROP TABLE dbo.Attendance;

COMMIT TRANSACTION;
