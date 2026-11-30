// Vercel runs "vercel-build" instead of "build" when it exists.
// Production deploys migrate the production database first; a failed migration fails the deploy,
// so the old version stays live. Preview deploys never touch the production database.
import { execSync } from "node:child_process";
const env = process.env.VERCEL_ENV;
if (env === "production") {
  console.log("[deploy] running migrations");
  execSync("node scripts/migrate.mjs", { stdio: "inherit" });
} else {
  console.log(`[deploy] ${env ?? "local"} build: migrations skipped`);
}
execSync("npx --no-install next build", { stdio: "inherit" });
