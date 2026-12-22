module.exports = function authorizeRoles(...allowedRoles) {
  return function roleAuthorization(req, res, next) {
    const currentRoles = req.user?.roles ?? req.user?.role;
    const roles = Array.isArray(currentRoles)
      ? currentRoles
      : typeof currentRoles === "string"
        ? [currentRoles]
        : [];
    if (!allowedRoles.some((role) => roles.includes(role))) return res.status(403).json({ error: "Forbidden" });
    next();
  };
};

