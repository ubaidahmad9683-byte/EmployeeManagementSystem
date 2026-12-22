const mysql = require("mysql2/promise");
module.exports = mysql.createPool({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT || 3306),
  database: process.env.MYSQL_DATABASE,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
  waitForConnections: true,
  charset: "utf8mb4",
  timezone: "Z",
  enableKeepAlive: true,
});

