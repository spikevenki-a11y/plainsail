// Applies supabase/migrations/*.sql in order, each in its own transaction, once.
// Usage: DATABASE_URL=postgres://... node scripts/migrate.mjs [--local]   (--local also runs supabase/local/bootstrap.sql first)
// On a hosted Supabase project you can use `supabase db push` instead; both read the same folder.
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL"); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
const dir = path.join(process.cwd(), "supabase", "migrations");
try {
  if (process.argv.includes("--local")) {
    await sql.unsafe(fs.readFileSync(path.join(process.cwd(), "supabase", "local", "bootstrap.sql"), "utf8"));
    console.log("bootstrap: local Supabase stand-in ready");
  }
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
  await sql.end();
}
