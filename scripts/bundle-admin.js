// Builds the admin site (../Reelboard-admin) and copies it to admin-dist/,
// so a deploy (Dockerfile) serves it at /admin. Run before `fly deploy`:
//   npm run bundle-admin
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const admin = path.resolve(root, "..", "Reelboard-admin");
const target = path.join(root, "admin-dist");

if (!fs.existsSync(path.join(admin, "package.json"))) {
  console.error(`No admin site at ${admin}`);
  process.exit(1);
}
execSync("npm run build", { cwd: admin, stdio: "inherit" });
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(admin, "dist"), target, { recursive: true });
console.log(`Admin site copied to ${target}`);
