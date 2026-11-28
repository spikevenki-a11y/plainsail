"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/app/auth-card";
import { signInWithGoogle, signUpWithPassword } from "@/lib/auth-actions";

export function SignupForm() {
  const [state, action, pending] = useActionState(signUpWithPassword, null);
  if (state?.ok) return <><Notice tone="ok">{state.message}</Notice><p className="mt-4 text-center text-sm text-fg-muted">Wrong address? <Link href="/signup" className="text-fg-accent hover:underline">Start again</Link></p></>;
  return (
    <div className="mt-6 flex flex-col gap-4">
      <form action={signInWithGoogle}><Button type="submit" size="lg" className="w-full">Sign up with Google</Button></form>
      <div className="flex items-center gap-3 text-sm text-fg-subtle" aria-hidden><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
      <form action={action} className="flex flex-col gap-4">
        <Field label="Your name" required>{(p) => <Input {...p} name="name" autoComplete="name" maxLength={80} inputSize="lg" />}</Field>
        <Field label="Work email" required>{(p) => <Input {...p} name="email" type="email" autoComplete="email" inputSize="lg" />}</Field>
        <Field label="Password" required help="At least 10 characters." error={state && !state.ok ? state.error : undefined}>{(p) => <Input {...p} name="password" type="password" autoComplete="new-password" minLength={10} inputSize="lg" />}</Field>
        <Button type="submit" variant="primary" size="lg" loading={pending}>Create account</Button>
      </form>
      <p className="text-center text-sm text-fg-muted">By creating an account you agree to the <Link href="/legal/terms" className="text-fg-accent hover:underline">terms</Link> and <Link href="/legal/privacy" className="text-fg-accent hover:underline">privacy policy</Link>.</p>
      <p className="text-center">Already have an account? <Link href="/login" className="font-semibold text-fg-accent hover:underline">Sign in</Link></p>
    </div>
  );
}
