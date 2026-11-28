import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import * as data from "@/lib/data";

/** Fake session for the slice: a cookie holding the user id. Supabase Auth replaces this in /replica-backend. */
export const SESSION_COOKIE = "demo_uid";

export async function currentUser() {
  await connection();
  const uid = (await cookies()).get(SESSION_COOKIE)?.value;
  return uid ? data.getUser(uid) : null;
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
