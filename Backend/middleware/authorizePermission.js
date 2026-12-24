const database = require("../config/database");

function authorizePermission(permission, scope = "Any", db = database) {
  const permissions = Array.isArray(permission)
    ? [...new Set(permission)]
    : [permission];
  if (!permissions.length ||
      permissions.some(item => typeof item !== "string" || !item.trim()) ||
      !["Any", "All"].includes(scope)) {
    throw new Error("A permission and valid authorization scope are required");
  }

  const requiresUnscopedGrant = scope === "All";
  const permissionCondition = permissions.length === 1
    ? "`p`.`Key` = ?"
    : `\`p\`.\`Key\` IN (${permissions.map(() => "?").join(", ")})`;
  return async function permissionAuthorization(req, res, next) {
    if (!req.user) return res.status(401).send();

    const rawRoles = req.user.role;
    const roles = [...new Set((Array.isArray(rawRoles) ? rawRoles : [rawRoles])
      .filter((role) => typeof role === "string" && role.length > 0))];
    if (!roles.length || roles.length > 100) return res.status(403).send();

    const roleParameters = roles.map(() => "?");

    try {
      const [rows] = await db.query(
        `SELECT 1 AS \`allowed\`
         FROM \`AspNetRoles\` AS r
         INNER JOIN \`RolePermissions\` AS rp ON rp.\`RoleId\` = r.\`Id\`
         INNER JOIN \`Permissions\` AS p ON p.\`Id\` = rp.\`PermissionId\`
         WHERE r.\`Name\` IN (${roleParameters.join(", ")})
           AND ${permissionCondition}
           AND rp.\`Grant\` ${requiresUnscopedGrant ? "= 'Yes'" : "<> 'No'"}
         LIMIT 1`,
        [...roles, ...permissions],
      );
      if (!rows.length) return res.status(403).send();
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = authorizePermission;
