import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import * as data from "@/lib/data";
import { authMode } from "@/lib/config";
import { supabaseServer } from "@/lib/supabase/server";

/** Local demo session cookie (DEV_LOGIN=1 only). */
export const SESSION_COOKIE = "demo_uid";

/** The signed-in user's id, verified: Supabase checks the JWT with its auth server (getUser, not getSession). */
export async function currentUserId(): Promise<string | null> {
  await connection();
  const mode = authMode();
  if (mode === "supabase") {
    const { data: { user } } = await (await supabaseServer()).auth.getUser();
    return user?.id ?? null;
  }
  if (mode === "dev") return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  return null;
}
export async function currentUser() {
  const id = await currentUserId();
  return id ? data.getUser(id) : null;
}
export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}
/** Signed in and belongs to an org; otherwise to onboarding. */
export async function requireMember() {
  const u = await requireUser();
  const orgs = await data.listOrgs(u.id);
  if (!orgs.length) redirect("/onboarding");
  return { user: u, org: orgs[0], orgs };
}
