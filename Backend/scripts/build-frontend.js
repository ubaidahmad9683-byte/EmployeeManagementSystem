const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const frontendDirectory = path.resolve(__dirname, "../../Frontend/ERPAurstech.Web");
const angularCli = path.join(frontendDirectory, "node_modules", "@angular", "cli", "bin", "ng.js");
if (!fs.existsSync(angularCli)) {
  const installResult = spawnSync("npm", ["ci"], {
    cwd: frontendDirectory,
    shell: process.platform === "win32",
    stdio: "inherit",
  });

  if (installResult.error) throw installResult.error;
  if (installResult.status !== 0) process.exit(installResult.status || 1);
}

if (!fs.existsSync(angularCli)) {
  throw new Error(`Angular CLI was not found at ${angularCli}`);
}

const buildResult = spawnSync(process.execPath, [angularCli, "build"], {
  cwd: frontendDirectory,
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
