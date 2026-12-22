const databasePool = require("../config/database");

async function health(req, res) { res.json({ status: "ok" }); }

async function migrationStatus(req, res) {
  let database = "not-configured";
  try {
    await databasePool.query("SELECT 1");
    database = "connected";
  } catch (error) {
    database = "unavailable";
    const code = /^[A-Z0-9_]+$/.test(error.code || "") ? error.code : "MYSQL_ERROR";
    console.error(`MySQL health check failed (${code})`);
  }
  res.json({
    backend: "Node.js Express",
    database,
    migration: "incomplete; MySQL ERPDelivery",
  });
}

function moduleStatus(module) {
  return function moduleStatusHandler(req, res) {
    res.json({ module, status: "pending-live-contract-and-database-port" });
  };
}

module.exports = { health, migrationStatus, moduleStatus };

