const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const frontendDirectory = path.resolve(__dirname, "../../Frontend/ERPAurstech.Web");
const buildResult = spawnSync("npm", ["run", "build"], {
  cwd: frontendDirectory,
  shell: process.platform === "win32",
  stdio: "inherit",
});

if (buildResult.error) throw buildResult.error;
if (buildResult.status !== 0) process.exit(buildResult.status || 1);

const buildDirectory = path.join(frontendDirectory, "dist", "ERPAurstech.Web", "browser");
const indexFile = path.join(buildDirectory, "index.html");
if (!fs.existsSync(indexFile)) {
  throw new Error(`Angular build did not produce ${indexFile}`);
}

const publicDirectory = path.join(__dirname, "..", "public");
fs.cpSync(buildDirectory, publicDirectory, { recursive: true, force: true });
console.log(`Copied Angular production build to ${publicDirectory}`);
