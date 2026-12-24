require("dotenv").config();
const app = require("./app");
const port = Number(process.env.PORT || 8080);
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`ERP Node.js backend listening on port ${port}`);
});

module.exports = server;

