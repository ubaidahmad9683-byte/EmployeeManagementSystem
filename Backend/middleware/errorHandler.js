module.exports = function errorHandler(err, req, res, next) {
  void next;
  const status = err.status || (err.message === "Origin is not allowed" ? 403 : 500);
  res.status(status).json({ error: status >= 500 ? "Internal server error" : err.message });
};

