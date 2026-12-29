import "server-only";
import postgres from "postgres";

/*
 * One pool per server process. Two ways in:
 *  - asUser(uid, fn): a transaction running as Postgres role `authenticated` with the user's id in
 *    request.jwt.claims, exactly what Supabase's REST API does. Row level security decides what the
 *    query sees and may change. This is the default for everything a person does.
 *  - asService(fn): the table owner, which bypasses RLS. Only for things no single user is allowed
 *    to do: creating an org, writing someone else's notification, Stripe webhooks, scheduled jobs.
 */
type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const g = globalThis as unknown as { __sql?: Sql };

export function sql(): Sql {
  if (g.__sql) return g.__sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  g.__sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    prepare: false, // works through Supabase's transaction pooler (port 6543)
    idle_timeout: 20,
    onnotice: () => {},
    transform: {
      ...postgres.camel,
      value: { from: (v: unknown) => (v instanceof Date ? v.toISOString() : v) },
    },
  });
  return g.__sql;
}

export async function asUser<T>(uid: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    const claims = JSON.stringify({ sub: uid, role: "authenticated" });
    await tx`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${claims}, true), set_config('request.jwt.claim.sub', ${uid}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(fn) as Promise<T>;
}

/**
 * Table owner, but with the user's id set, so triggers record who did it and space_role() answers for
 * them. RLS does NOT apply: the caller must check the role itself before writing.
 */
export async function asServiceFor<T>(uid: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true), set_config('request.jwt.claim.sub', ${uid}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

/** Postgres error → sentence a person can act on. Unknown errors are logged without user data. */
export function friendly(e: unknown, fallback = "That didn’t go through. Try once more."): string {
  const err = e as { code?: string; message?: string; constraint_name?: string; constraint?: string };
  const msg = err?.message ?? "";
  const constraint = err?.constraint_name ?? err?.constraint ?? "";
  const known: [RegExp, string][] = [
    [/parent must be one level above/, "That parent doesn’t fit: epics hold stories, tasks and bugs; those hold sub-tasks."],
    [/sub-task needs a parent/, "A sub-task needs a parent item."],
    [/sub-task must be in its parent/, "A sub-task must be in the same project as its parent."],
    [/sprint not open in this space/, "That sprint isn’t open."],
    [/transition not allowed/, "The workflow doesn’t allow that move."],
    [/work type not in space|status not in space/, "That value doesn’t belong to this project."],
    [/open sub-tasks under done items: (.*)/, "Finish or move the open sub-tasks under $1 first."],
    [/only space admins can (start|complete) sprints/, "Only project admins can $1 sprints."],
    [/sprint not found or not future/, "This sprint has already started."],
    [/sprint not active/, "This sprint isn’t running."],
    [/destination sprint must be a future sprint/, "Pick a sprint that hasn’t started yet."],
    [/a team needs at least one owner/, "A team needs at least one owner. Make someone else an owner first."],
    [/space lead must be in the team/, "The project lead has to be someone in this team."],
    [/storage path doesn.t match the item/, "That upload doesn’t belong to this item."],
    [/only owners can transfer ownership/, "Only an owner can make someone an owner."],
    [/new owner must be a member of the team/, "The new owner has to be a member (not a guest) of the team."],
    [/that person is not in this team/, "That person isn’t in this team."],
    [/sprint state changes go through/, "Use Start sprint or Complete sprint to change a sprint’s state."],
  ];
  for (const [re, text] of known) { const m = msg.match(re); if (m) return text.replace("$1", m[1] ?? ""); }
  if (err?.code === "23505") {
    if (constraint.includes("one_active_sprint")) return "Another sprint is already running. Complete it first.";
    if (constraint.includes("spaces_org_id_key")) return "That key is already used in your team.";
    if (constraint.includes("rank")) return "The list changed while you were dragging. Try again.";
    return "That already exists.";
  }
  if (err?.code === "42501") return "You don’t have permission to do that.";
  if (err?.code === "23514") return "That value isn’t allowed here.";
  if (err?.code === "22P02") return "That doesn’t look like a valid value.";
  console.error("[db]", err?.code ?? "", msg.slice(0, 200));
  return fallback;
}
