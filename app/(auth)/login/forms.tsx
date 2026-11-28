"use client";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Avatar } from "@/components/ui/display";
import { signInAs, signInWithEmail, signUp } from "@/lib/client-actions";

type Demo = { id: string; displayName: string; email: string; role: string | null };
const roleText: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest · view only on Website" };

export function LoginForms({ demo }: { demo: Demo[] }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, inAction, inPending] = useActionState(signInWithEmail, null);
  const [upState, upAction, upPending] = useActionState(signUp, null);
  const [pendingDemo, startDemo] = useTransition();
  const [which, setWhich] = useState<string>();

  return (
    <div className="rounded-md bg-bg p-6 shadow-card sm:p-8">
      <h1 className="text-center text-lg font-semibold">{mode === "in" ? "Sign in to your team" : "Create your account"}</h1>
      <p className="mt-1 text-center text-fg-muted">{mode === "in" ? "Plan sprints, track work, ship together." : "It takes a minute. You'll set up your team next."}</p>

      {mode === "in" ? (
        <form action={inAction} className="mt-6 flex flex-col gap-4">
          <Field label="Work email" error={inState && !inState.ok ? inState.error : undefined}>{(p) => (
            <Input {...p} name="email" type="email" autoComplete="email" required placeholder="you@company.com" inputSize="lg" />
          )}</Field>
          <Button type="submit" variant="primary" size="lg" loading={inPending}>Continue</Button>
          <p className="text-center text-sm text-fg-muted">No password in this preview. Real sign-in (magic link and Google) arrives with the backend.</p>
        </form>
      ) : (
        <form action={upAction} className="mt-6 flex flex-col gap-4">
          <Field label="Your name" required>{(p) => <Input {...p} name="name" autoComplete="name" inputSize="lg" maxLength={80} />}</Field>
          <Field label="Work email" required error={upState && !upState.ok ? upState.error : undefined}>{(p) => (
            <Input {...p} name="email" type="email" autoComplete="email" inputSize="lg" placeholder="you@company.com" />
          )}</Field>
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
              <li key={u.id}>
                <button
                  type="button"
                  disabled={pendingDemo}
                  onClick={() => { setWhich(u.id); startDemo(async () => { await signInAs(u.id); }); }}
                  className="flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-surface-hover disabled:opacity-60"
                >
                  <Avatar name={u.displayName} size={32} />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{u.displayName}</span><span className="block text-sm text-fg-muted">{u.role ? roleText[u.role] : "No team yet"}</span></span>
                  {pendingDemo && which === u.id && <span className="text-sm text-fg-muted">Signing in…</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
