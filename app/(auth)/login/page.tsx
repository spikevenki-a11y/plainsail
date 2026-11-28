import { Suspense } from "react";
import { redirect } from "next/navigation";
import * as data from "@/lib/data";
import { authMode } from "@/lib/config";
import { currentUserId } from "@/lib/session";
import { AuthCard, Notice } from "@/components/app/auth-card";
import { Skeleton } from "@/components/ui/display";
import { DevLogin, SupabaseLogin } from "./forms";

export const metadata = { title: "Sign in · App" };
type Props = { searchParams: Promise<Record<string, string | undefined>> };

const notices: Record<string, [tone: "ok" | "err" | "info", text: string]> = {
  "error=link": ["err", "That link has expired or was already used. Ask for a new one below."],
  "error=google": ["err", "Google sign-in didn’t finish. Try again."],
  "error=config": ["err", "Sign-in isn’t set up on this server yet."],
  "signedout=all": ["ok", "You’re signed out on every device."],
  "deleted=1": ["ok", "Your account and its data are deleted."],
  "invite=1": ["info", "Sign in or create an account with the address the invite went to."],
};

export default function LoginPage(props: Props) {
  return <AuthCard title="Sign in to your team" subtitle="Plan sprints, track work, ship together."><Suspense fallback={<Skeleton className="mt-6 h-72 w-full" />}><Content {...props} /></Suspense></AuthCard>;
}
async function Content({ searchParams }: Props) {
  const sp = await searchParams;
  if (await currentUserId()) redirect(sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/");
  const key = Object.keys(notices).find((k) => { const [a, b] = k.split("="); return sp[a] === b; });
  const notice = key ? <Notice tone={notices[key][0]}>{notices[key][1]}</Notice> : null;
  const mode = authMode();
  if (mode === "unconfigured") return <Notice tone="err">Sign-in isn’t configured. Set SUPABASE_URL and SUPABASE_ANON_KEY (or DEV_LOGIN=1 for local demo data).</Notice>;
  if (mode === "dev") {
    const demo = await data.listDemoUsers();
    return <>{notice}<DevLogin next={sp.next} demo={demo.map((u) => ({ id: u.id, displayName: u.displayName, role: u.role }))} /></>;
  }
  return <>{notice}<SupabaseLogin next={sp.next} /></>;
}
