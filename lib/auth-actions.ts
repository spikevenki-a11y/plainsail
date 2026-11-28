"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as data from "@/lib/data";
import { authMode, safeNext, siteUrl } from "@/lib/config";
import { SESSION_COOKIE, currentUserId } from "@/lib/session";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

/*
 * Sign-in, sign-up, password reset, magic link, Google, sign out (here or everywhere), account deletion.
 * Supabase Auth does the credential work and sends the auth emails; we never see or store passwords.
 * Messages never reveal whether an email has an account (no enumeration).
 */
type State = { ok: boolean; error?: string; message?: string } | null;
const email = z.string().trim().toLowerCase().email("Enter a valid email address.");
const password = z.string().min(10, "Use at least 10 characters.").max(128, "That’s too long.");
const err = (error: string): State => ({ ok: false, error });
const callback = (next: string) => `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;

function requireSupabase() {
  if (authMode() !== "supabase") throw new Error("Sign-in isn’t configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.");
}
/** Supabase's own message for rate limits is fine to show; everything else becomes generic. */
function authError(e: { message?: string; status?: number; code?: string } | null, fallback: string) {
  if (!e) return fallback;
  if (e.status === 429 || /rate limit/i.test(e.message ?? "")) return "Too many attempts. Wait a few minutes and try again.";
  if (e.code === "email_not_confirmed") return "Confirm your email first. We sent you a link when you signed up.";
  if (e.code === "weak_password") return "Pick a stronger password: longer, and not one you use elsewhere.";
  return fallback;
}

export async function signInWithPassword(_: State, form: FormData): Promise<State> {
  requireSupabase();
  const p = z.object({ email, password: z.string().min(1, "Enter your password.") }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!p.success) return err(p.error.issues[0].message);
  const supabase = await supabaseServer();
  const { data: d, error } = await supabase.auth.signInWithPassword(p.data);
  if (error || !d.user) return err(authError(error, "That email and password don’t match."));
  await data.onSignIn({ id: d.user.id, email: d.user.email!, name: d.user.user_metadata?.full_name });
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function signUpWithPassword(_: State, form: FormData): Promise<State> {
  requireSupabase();
  const p = z.object({ name: z.string().trim().min(1, "Tell us your name.").max(80), email, password }).safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  if (!p.success) return err(p.error.issues[0].message);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signUp({ email: p.data.email, password: p.data.password, options: { emailRedirectTo: callback("/onboarding"), data: { full_name: p.data.name } } });
  if (error && error.status === 429) return err(authError(error, ""));
  if (error && error.code === "weak_password") return err(authError(error, ""));
  // Same answer whether or not the address already has an account.
  return { ok: true, message: `We sent a confirmation link to ${p.data.email}. Open it to finish creating your account.` };
}

export async function sendMagicLink(_: State, form: FormData): Promise<State> {
  requireSupabase();
  const p = email.safeParse(form.get("email"));
  if (!p.success) return err(p.error.issues[0].message);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({ email: p.data, options: { emailRedirectTo: callback(safeNext(String(form.get("next") ?? ""))), shouldCreateUser: true } });
  if (error?.status === 429) return err(authError(error, ""));
  return { ok: true, message: `If ${p.data} can sign in, a link is on its way. It works once, for one hour.` };
}

export async function signInWithGoogle(form: FormData) {
  requireSupabase();
  const supabase = await supabaseServer();
  const { data: d, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback(safeNext(String(form.get("next") ?? ""))), scopes: "openid email profile" },
  });
  if (error || !d.url) redirect("/login?error=google");
  redirect(d.url);
}

export async function requestPasswordReset(_: State, form: FormData): Promise<State> {
  requireSupabase();
  const p = email.safeParse(form.get("email"));
  if (!p.success) return err(p.error.issues[0].message);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.resetPasswordForEmail(p.data, { redirectTo: callback("/reset-password") });
  if (error?.status === 429) return err(authError(error, ""));
  return { ok: true, message: `If ${p.data} has an account, a reset link is on its way.` };
}

/** After a recovery link, the user has a short-lived session and sets a new password here. */
export async function updatePassword(_: State, form: FormData): Promise<State> {
  requireSupabase();
  const p = z.object({ password, confirm: z.string() }).refine((x) => x.password === x.confirm, { message: "The two passwords don’t match.", path: ["confirm"] })
    .safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!p.success) return err(p.error.issues[0].message);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password: p.data.password });
  if (error) return err(authError(error, "That link has expired. Ask for a new reset email."));
  // sign out other devices: someone resetting a password may be locking out an intruder
  await supabase.auth.signOut({ scope: "others" });
  redirect("/?password=updated");
}

export async function signOut(form?: FormData) {
  const everywhere = form?.get("scope") === "global";
  if (authMode() === "supabase") await (await supabaseServer()).auth.signOut({ scope: everywhere ? "global" : "local" });
  (await cookies()).delete(SESSION_COOKIE);
  redirect(everywhere ? "/login?signedout=all" : "/login");
}

export async function deleteAccount(_: State, form: FormData): Promise<State> {
  if (String(form.get("confirm") ?? "").trim() !== "DELETE") return err("Type DELETE to confirm.");
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const prep = await data.prepareAccountDeletion(uid);
  if (!prep.ok) return err(prep.error);
  if (authMode() === "supabase") {
    const { error } = await supabaseAdmin().auth.admin.deleteUser(uid); // cascades: profile, memberships, watchers, notifications
    if (error) return err("We couldn’t delete the account. Try again, or contact support.");
    await (await supabaseServer()).auth.signOut({ scope: "local" }).catch(() => {});
  } else {
    await data.deleteAuthUserLocally(uid);
    (await cookies()).delete(SESSION_COOKIE);
  }
  redirect("/login?deleted=1");
}

export async function updateProfile(_: State, form: FormData): Promise<State> {
  const uid = await currentUserId();
  if (!uid) redirect("/login");
  const tz = Intl.supportedValuesOf("timeZone");
  const p = z.object({
    displayName: z.string().trim().min(1, "Your name can’t be empty.").max(80),
    timeZone: z.string().refine((v) => v === "UTC" || tz.includes(v), "Pick a time zone from the list."),
    emailNotifications: z.boolean(),
  }).safeParse({ displayName: form.get("displayName"), timeZone: form.get("timeZone"), emailNotifications: form.get("emailNotifications") === "on" });
  if (!p.success) return err(p.error.issues[0].message);
  const r = await data.updateProfile(uid, p.data);
  return r.ok ? { ok: true, message: "Saved." } : err(r.error);
}

// ---------------------------------------------------------------- local demo login (DEV_LOGIN=1 only)
function requireDev() {
  if (authMode() !== "dev") throw new Error("Demo sign-in is off.");
}
async function setDevSession(userId: string) {
  (await cookies()).set(SESSION_COOKIE, userId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}
export async function devSignInAs(userId: string) {
  requireDev();
  if (!(await data.getUser(userId))) return { ok: false, error: "That demo account doesn’t exist." } as const;
  await setDevSession(userId);
  redirect("/");
}
export async function devSignUp(_: State, form: FormData): Promise<State> {
  requireDev();
  const p = z.object({ name: z.string().trim().min(1, "Tell us your name.").max(80), email }).safeParse({ name: form.get("name"), email: form.get("email") });
  if (!p.success) return err(p.error.issues[0].message);
  const r = await data.signUp(p.data.name, p.data.email);
  if (!r.ok) return err(r.error);
  await setDevSession(r.data.id);
  redirect((await data.listOrgs(r.data.id)).length ? "/" : "/onboarding");
}
export async function devSignInWithEmail(_: State, form: FormData): Promise<State> {
  requireDev();
  const u = await data.getUserByEmail(String(form.get("email") ?? ""));
  if (!u) return err("No demo account uses that email.");
  await setDevSession(u.id);
  redirect(safeNext(String(form.get("next") ?? "")));
}
