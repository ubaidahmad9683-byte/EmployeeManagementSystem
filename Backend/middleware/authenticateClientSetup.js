const jwt = require("jsonwebtoken");
const database = require("../config/database");

function reject(res) {
  return res.status(401).json({ error: "Invalid or expired token" });
}

module.exports = async function authenticateClientSetup(req, res, next) {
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
    claims.purpose !== "client-password-setup"
  ) {
    return reject(res);
  }

  try {
    const [rows] = await database.query(
      `SELECT u.\`Id\`, u.\`SecurityStamp\`, u.\`IsActive\`, u.\`ClientAccountStatus\`,
         u.\`FirstTimeLogin\`, u.\`MustChangePassword\`, u.\`TemporaryPasswordExpiresAt\`
       FROM \`AspNetUsers\` AS u
       INNER JOIN \`Clients\` AS c ON c.\`UserId\` = u.\`Id\`
       WHERE u.\`Id\` = ? AND c.\`RegistrationStatus\` = 'Approved'
       LIMIT 1`,
      [claims.sub],
    );
    const user = rows[0];
    const expiresAt = user?.TemporaryPasswordExpiresAt
      ? new Date(user.TemporaryPasswordExpiresAt)
      : null;
    if (
      !user ||
      !user.IsActive ||
      user.ClientAccountStatus !== "ApprovedPasswordSetupPending" ||
      !user.FirstTimeLogin ||
      !user.MustChangePassword ||
      !expiresAt ||
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt <= new Date() ||
      user.SecurityStamp !== claims.security_stamp
    ) {
      return reject(res);
    }

    req.user = claims;
    return next();
  } catch (error) {
    return next(error);
  }
};
