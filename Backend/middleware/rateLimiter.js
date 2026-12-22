const crypto = require("node:crypto");

function createRateLimiter({ limit, windowMs, clock = Date.now }) {
  const windows = new Map();

  return function rateLimit(req, res, next) {
    const now = clock();
    const key = req.ip || req.socket?.remoteAddress || "unknown";
    let window = windows.get(key);
    if (!window || window.expiresAt <= now) {
      window = { count: 0, expiresAt: now + windowMs };
      windows.set(key, window);
    }

    if (window.count >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((window.expiresAt - now) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        title: "Too many requests.",
        status: 429,
        detail: "Please wait before trying again.",
        instance: req.originalUrl?.split("?")[0] || req.path,
        traceId: crypto.randomUUID(),
      });
      return;
    }

    window.count += 1;
    next();
  };
}

module.exports = createRateLimiter;
