/*
    Grant client roles access to their own billing-period history.
    Existing non-denied grants are preserved.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

UPDATE rolePermission
SET [Grant] = N'Own',
    UpdatedAt = SYSUTCDATETIME(),
    UpdatedByUserId = NULL
FROM dbo.RolePermissions AS rolePermission
INNER JOIN dbo.AspNetRoles AS applicationRole
    ON applicationRole.Id = rolePermission.RoleId
INNER JOIN dbo.Permissions AS permission
    ON permission.Id = rolePermission.PermissionId
WHERE applicationRole.Name = N'Client'
  AND permission.[Key] = N'Billing.Read'
  AND rolePermission.[Grant] = N'No';

COMMIT TRANSACTION;
