// LOCAL ONLY: drop and recreate the database in DATABASE_URL, apply migrations, load the demo team.
import { execFileSync } from "node:child_process";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL"); process.exit(1); }
if (!/localhost|127\.0\.0\.1|host=\//.test(url)) { console.error("Refusing: db:reset only runs against a local database."); process.exit(1); }
const u = new URL(url);
const name = u.pathname.slice(1);
const admin = new URL(url); admin.pathname = "/postgres";
const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
await sql.unsafe(`select pg_terminate_backend(pid) from pg_stat_activity where datname = '${name.replace(/'/g, "")}' and pid <> pg_backend_pid()`);
await sql.unsafe(`drop database if exists "${name.replace(/"/g, "")}"`);
await sql.unsafe(`create database "${name.replace(/"/g, "")}"`);
await sql.end();
execFileSync("node", ["scripts/migrate.mjs", "--local"], { stdio: "inherit" });
execFileSync("npx", ["tsx", "--conditions=react-server", "scripts/seed.mts"], { stdio: "inherit" });
