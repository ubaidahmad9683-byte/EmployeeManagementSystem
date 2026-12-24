const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("node:path");
const fs = require("node:fs");
const apiRouter = require("./routes");
const errorHandler = require("./middleware/errorHandler");
const notFound = require("./middleware/notFound");
const createRateLimiter = require("./middleware/rateLimiter");

const app = express();
const frontendDirectory = path.join(__dirname, "public");
const globalRateLimiter = createRateLimiter({ limit: 300, windowMs: 60 * 1000 });
const authenticationRateLimiter = createRateLimiter({ limit: 10, windowMs: 60 * 1000 });
const frontendAssets = express.static(frontendDirectory, { index: false });
const corsOptions = (req, callback) => {
  const origin = req.get("origin");
  if (!origin) return callback(null, { origin: false });

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return callback(new Error("Origin is not allowed"));
  }

  const forwardedProtocol = req.get("x-forwarded-proto");
  const requestProtocol = (forwardedProtocol || req.protocol).split(",")[0].trim();
  const requestHost = req.get("host");
  const sameOrigin = parsedOrigin.protocol === `${requestProtocol}:`
    && parsedOrigin.host.toLowerCase() === requestHost.toLowerCase();
  if (sameOrigin) return callback(null, { origin: false });
  if (origins.includes(origin)) return callback(null, { origin: true, credentials: true });
  return callback(new Error("Origin is not allowed"));
};
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false }));
const origins = (process.env.CORS_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
app.use("/api", cors(corsOptions));
app.use(globalRateLimiter);
app.use("/api/v1/auth", authenticationRateLimiter);
app.use("/api/v1/client-auth", authenticationRateLimiter);
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use("/api", apiRouter);
app.get("/", (req, res) => {
  const indexFile = path.join(frontendDirectory, "index.html");
  if (fs.existsSync(indexFile)) {
    res.sendFile(indexFile);
    return;
  }
  res.status(200).json({ status: "ok", service: "ERP backend" });
});
app.use((req, res, next) => {
  if (req.path === "/api" || req.path.startsWith("/api/")) return next();
  frontendAssets(req, res, next);
});
app.get(/.*/, (req, res, next) => {
  if (req.path === "/api" || req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(frontendDirectory, "index.html"), (error) => {
    if (error) next(error);
  });
});
app.use(notFound);
app.use(errorHandler);
module.exports = app;

