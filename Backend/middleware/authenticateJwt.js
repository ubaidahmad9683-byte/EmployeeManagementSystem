const jwt = require("jsonwebtoken");
const database = require("../config/database");

function reject(res) {
  return res.status(401).json({ error: "Invalid or expired token" });
}

function normalizedRoles(value) {
  if (typeof value === "string") return [value];
  if (!Array.isArray(value) || value.some((role) => typeof role !== "string")) return null;
  return value;
}

module.exports = async function authenticateJwt(req, res, next) {
  const authorization = req.get("authorization");
  const [scheme, token, extra] = authorization ? authorization.split(" ") : [];
  const secret = process.env.JWT_SECRET;
  if (
    scheme !== "Bearer" ||
    !token ||
    extra ||
    !secret ||
    Buffer.byteLength(secret, "utf8") < 32
  ) {
    return reject(res);
  }

  let claims;
  try {
    claims = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: process.env.JWT_ISSUER || "ERP",
      audience: process.env.JWT_AUDIENCE || "ERP.Client",
      clockTolerance: 60,
    });
  } catch {
    return reject(res);
  }

  if (
    !claims ||
    typeof claims !== "object" ||
    typeof claims.sub !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.sub) ||
    typeof claims.security_stamp !== "string" ||
    !claims.security_stamp ||
    Object.prototype.hasOwnProperty.call(claims, "purpose")
  ) {
    return reject(res);
  }

  try {
    const [users] = await database.query(
      `SELECT \`Id\`, \`IsActive\`, \`SecurityStamp\`
       FROM \`AspNetUsers\`
       WHERE \`Id\` = ?`,
      [claims.sub],
    );
    const user = users[0];
    if (
      !user ||
      !user.IsActive ||
      user.SecurityStamp !== claims.security_stamp
    ) {
      return reject(res);
    }

    const [roles] = await database.query(
      `SELECT r.\`Name\`
       FROM \`AspNetUserRoles\` AS ur
       INNER JOIN \`AspNetRoles\` AS r ON r.\`Id\` = ur.\`RoleId\`
       WHERE ur.\`UserId\` = ?`,
      [claims.sub],
    );
    const currentRoles = roles
      .map((role) => role.Name)
      .filter(Boolean)
      .sort();
    const tokenRoles = normalizedRoles(claims.role);
    if (
      !tokenRoles ||
      [...tokenRoles].sort().length !== currentRoles.length ||
      [...tokenRoles].sort().some((role, index) => role !== currentRoles[index])
    ) {
      return reject(res);
    }

    req.user = claims;
    next();
  } catch (error) {
    next(error);
  }
};
