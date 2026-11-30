// Builds the Mallakhamb client and copies it to public/mallakhamb so Next.js serves it.
// Use `--if-missing` to skip when it has already been built.
import { execSync } from "node:child_process";
import { cpSync, rmSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const client = resolve(root, "mallakhamb/client");
const out = resolve(root, "public/mallakhamb");

if (process.argv.includes("--if-missing") && existsSync(resolve(out, "index.html"))) {
  process.exit(0);
}

const run = (cmd) => execSync(cmd, { cwd: client, stdio: "inherit" });

console.log("Building Mallakhamb client...");
if (!existsSync(resolve(client, "node_modules"))) run("npm install --include=dev --no-audit --no-fund");
run("npm run build");
rmSync(out, { recursive: true, force: true });
cpSync(resolve(client, "dist"), out, { recursive: true });
console.log("Mallakhamb client copied to public/mallakhamb");
