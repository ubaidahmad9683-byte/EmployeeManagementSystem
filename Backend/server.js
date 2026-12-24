require("dotenv").config();
const app = require("./app");
const port = Number(process.env.PORT || 8080);
const requiredDatabaseVariables = [
  ["MYSQL_HOST/DB_HOST", process.env.MYSQL_HOST || process.env.DB_HOST],
  ["MYSQL_DATABASE/DB_NAME", process.env.MYSQL_DATABASE || process.env.DB_NAME],
  ["MYSQL_USER/DB_USER", process.env.MYSQL_USER || process.env.DB_USER],
  ["MYSQL_PASSWORD/DB_PASSWORD", process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD],
];
const missingDatabaseVariables = requiredDatabaseVariables
  .filter(([, value]) => !value)
  .map(([name]) => name);
if (missingDatabaseVariables.length) {
  console.error(`Missing database environment variables: ${missingDatabaseVariables.join(", ")}`);
}
if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
  console.error("Missing or invalid JWT_SECRET: JWT_SECRET must contain at least 32 bytes.");
}
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`ERP Node.js backend listening on port ${port}`);
});

module.exports = server;

