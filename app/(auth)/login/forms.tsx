"use client";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Avatar } from "@/components/ui/display";
import { Notice } from "@/components/app/auth-card";
import { devSignInAs, devSignInWithEmail, devSignUp, sendMagicLink, signInWithGoogle, signInWithPassword } from "@/lib/auth-actions";

export function SupabaseLogin({ next }: { next?: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [pwState, pwAction, pwPending] = useActionState(signInWithPassword, null);
  const [linkState, linkAction, linkPending] = useActionState(sendMagicLink, null);
  return (
    <div className="mt-6 flex flex-col gap-4">
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button type="submit" size="lg" className="w-full">
          Continue with Google
        </Button>
      </form>
      <div className="flex items-center gap-3 text-sm text-fg-subtle" aria-hidden><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
      {mode === "password" ? (
        <form action={pwAction} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Work email">{(p) => <Input {...p} name="email" type="email" autoComplete="email" required inputSize="lg" />}</Field>
          <Field label="Password" error={pwState && !pwState.ok ? pwState.error : undefined}>{(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required inputSize="lg" />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={pwPending}>Sign in</Button>
          <div className="flex justify-between text-sm">
            <Link href="/forgot-password" className="text-fg-accent hover:underline">Forgot password?</Link>
            <button type="button" className="text-fg-accent hover:underline" onClick={() => setMode("link")}>Email me a sign-in link</button>
          </div>
        </form>
      ) : (
        <form action={linkAction} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Work email" error={linkState && !linkState.ok ? linkState.error : undefined}>{(p) => <Input {...p} name="email" type="email" autoComplete="email" required inputSize="lg" />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={linkPending}>Email me a link</Button>
          {linkState?.ok && <Notice tone="ok">{linkState.message}</Notice>}
          <button type="button" className="text-sm text-fg-accent hover:underline" onClick={() => setMode("password")}>Use a password instead</button>
        </form>
      )}
      <p className="text-center">New here? <Link href="/signup" className="font-semibold text-fg-accent hover:underline">Create an account</Link></p>
    </div>
  );
}

type Demo = { id: string; displayName: string; email: string; role: string | null };
const roleText: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest · view only on Website" };

/** DEV_LOGIN=1 only: pick a seeded person, or make a throwaway account. */
export function DevLogin({ demo, next }: { demo: Demo[]; next?: string }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, inAction, inPending] = useActionState(devSignInWithEmail, null);
  const [upState, upAction, upPending] = useActionState(devSignUp, null);
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<string>();
  const [email, setEmail] = useState("");
  return (
    <div className="mt-6">
      <Notice tone="info">Local demo mode: no passwords. Real sign-in turns on when Supabase is configured.</Notice>
      {mode === "in" ? (
        <form action={inAction} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Work email" error={inState && !inState.ok ? inState.error : undefined}>{(p) => <Input {...p} name="email" type="email" required inputSize="lg" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={inPending}>Continue</Button>
        </form>
      ) : (
        <form action={upAction} className="mt-4 flex flex-col gap-4">
          <Field label="Your name" required>{(p) => <Input {...p} name="name" autoComplete="name" inputSize="lg" maxLength={80} />}</Field>
          <Field label="Work email" required error={upState && !upState.ok ? upState.error : undefined}>{(p) => <Input {...p} name="email" type="email" inputSize="lg" />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={upPending}>Create account</Button>
        </form>
      )}
      <p className="mt-4 text-center">
        {mode === "in" ? "New here? " : "Already have an account? "}
        <Button variant="link" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "Create an account" : "Sign in"}</Button>
      </p>
      {demo.length > 0 && (
        <section aria-labelledby="demo-h" className="mt-6 border-t border-border pt-5">
          <h2 id="demo-h" className="text-sm font-semibold text-fg-muted">Or try the demo team as</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {demo.map((u) => (
              <li key={u.id} className="flex items-center gap-2">
                <button type="button" disabled={pending} onClick={() => { setWhich(u.id); start(async () => { await devSignInAs(u.id); }); }}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-surface-hover disabled:opacity-60">
                  <Avatar name={u.displayName} size={32} />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{u.displayName}</span><span className="block text-sm text-fg-muted">{u.role ? roleText[u.role] : "No team yet"}</span></span>
                  {pending && which === u.id && <span className="text-sm text-fg-muted">Signing in…</span>}
                </button>
                <Button type="button" aria-label={`Fill ${u.email}`} disabled={pending} onClick={() => { setMode("in"); setEmail(u.email); }}>Fill</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
