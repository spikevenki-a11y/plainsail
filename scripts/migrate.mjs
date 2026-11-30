// Applies supabase/migrations/*.sql in order, each in its own transaction, once.
// Usage: DATABASE_URL=postgres://... node scripts/migrate.mjs [--local]   (--local also runs supabase/local/bootstrap.sql first)
// On a hosted Supabase project you can use `supabase db push` instead; both read the same folder.
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

// Migrations need a session connection (Supabase "direct" or "session pooler", port 5432), not the
// transaction pooler the app uses, because they hold a lock across statements. MIGRATE_DATABASE_URL wins.
const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (!url) { console.error("Set MIGRATE_DATABASE_URL or DATABASE_URL"); process.exit(1); }
if (/:6543\//.test(url)) console.warn("warning: port 6543 is the transaction pooler; use the session connection (port 5432) for migrations");
const sql = postgres(url, { max: 1, onnotice: () => {} });
const dir = path.join(process.cwd(), "supabase", "migrations");
try {
  if (process.argv.includes("--local")) {
    await sql.unsafe(fs.readFileSync(path.join(process.cwd(), "supabase", "local", "bootstrap.sql"), "utf8"));
    console.log("bootstrap: local Supabase stand-in ready");
  }
  // one migrator at a time: two deploys finishing together wait for each other instead of racing
  await sql`select pg_advisory_lock(727274)`;
  await sql`create schema if not exists app_migrations`;
  await sql`create table if not exists app_migrations.applied (version text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select version from app_migrations.applied`).map((r) => r.version));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    await sql.begin(async (tx) => {
      await tx.unsafe(fs.readFileSync(path.join(dir, f), "utf8"));
      await tx`insert into app_migrations.applied (version) values (${f})`;
    });
    console.log("applied", f);
  }
  console.log("migrations up to date");
} catch (e) {
  console.error("migration failed:", e.message);
  process.exitCode = 1;
} finally {
  await sql`select pg_advisory_unlock_all()`.catch(() => {});
  await sql.end();
}
