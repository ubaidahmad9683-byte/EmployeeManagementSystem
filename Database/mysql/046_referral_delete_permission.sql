START TRANSACTION;

INSERT INTO `Permissions` (`Id`, `Key`, `Description`)
SELECT UUID(), 'Referral.Delete', 'Delete submitted referrals that have no associated reward.'
WHERE NOT EXISTS (
    SELECT 1
    FROM `Permissions`
    WHERE `Key` = 'Referral.Delete'
);

INSERT INTO `RolePermissions` (`RoleId`, `PermissionId`, `Grant`, `UpdatedAt`)
SELECT role.`Id`, permission.`Id`, 'No', UTC_TIMESTAMP(6)
FROM `AspNetRoles` AS role
INNER JOIN `Permissions` AS permission
    ON permission.`Key` = 'Referral.Delete'
LEFT JOIN `RolePermissions` AS rolePermission
    ON rolePermission.`RoleId` = role.`Id`
   AND rolePermission.`PermissionId` = permission.`Id`
WHERE rolePermission.`RoleId` IS NULL;

COMMIT;
