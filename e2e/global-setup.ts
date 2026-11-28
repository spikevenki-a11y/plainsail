import { execFileSync } from "node:child_process";
// Fresh, seeded database for every run (local only; the script refuses remote URLs).
export default function globalSetup() {
  execFileSync("node", ["scripts/reset-local.mjs"], { stdio: "inherit", env: process.env });
}
