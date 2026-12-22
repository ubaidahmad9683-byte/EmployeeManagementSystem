module.exports = function authorizeRoles(...allowedRoles) {
  return function roleAuthorization(req, res, next) {
    const roles = Array.isArray(req.user?.roles) ? req.user.roles : [];
    if (!allowedRoles.some((role) => roles.includes(role))) return res.status(403).json({ error: "Forbidden" });
    next();
  };
};

