import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import * as data from "@/lib/data";
import { authMode, safeNext } from "@/lib/config";
import { supabaseServer } from "@/lib/supabase/server";

// Every emailed auth link and the Google redirect land here: confirm sign-up, magic link,
// password recovery (PKCE ?code=, or ?token_hash=&type= from our email templates).
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const back = (q: string) => NextResponse.redirect(new URL(`/login?${q}`, url.origin));
  if (authMode() !== "supabase") return back("error=config");
  const supabase = await supabaseServer();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const { data: d, error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type }) : { data: { user: null }, error: new Error("missing") };
  if (error || !d.user) return back("error=link");
  await data.onSignIn({ id: d.user.id, email: d.user.email!, name: d.user.user_metadata?.full_name ?? d.user.user_metadata?.name });
  const orgs = await data.listOrgs(d.user.id);
  return NextResponse.redirect(new URL(!orgs.length && next === "/" ? "/onboarding" : next, url.origin));
}
