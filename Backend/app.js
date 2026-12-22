const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const apiRouter = require("./routes");
const errorHandler = require("./middleware/errorHandler");
const notFound = require("./middleware/notFound");
const createRateLimiter = require("./middleware/rateLimiter");

const app = express();
const globalRateLimiter = createRateLimiter({ limit: 300, windowMs: 60 * 1000 });
const authenticationRateLimiter = createRateLimiter({ limit: 10, windowMs: 60 * 1000 });
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false }));
const origins = (process.env.CORS_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes(origin)) callback(null, true);
    else callback(new Error("Origin is not allowed"));
  },
  credentials: true,
}));
app.use(globalRateLimiter);
app.use("/api/v1/auth", authenticationRateLimiter);
app.use("/api/v1/client-auth", authenticationRateLimiter);
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use("/api", apiRouter);
app.use(notFound);
app.use(errorHandler);
module.exports = app;

