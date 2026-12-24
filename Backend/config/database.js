const mysql = require("mysql2/promise");
module.exports = mysql.createPool({
  host: process.env.MYSQL_HOST || process.env.DB_HOST,
  port: Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306),
  database: process.env.MYSQL_DATABASE || process.env.DB_NAME,
  user: process.env.MYSQL_USER || process.env.DB_USER,
  password: process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD,
  connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
  waitForConnections: true,
  charset: "utf8mb4",
  timezone: "Z",
  enableKeepAlive: true,
});

