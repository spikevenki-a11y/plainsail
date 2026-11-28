"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { AuthCard, Notice } from "@/components/app/auth-card";
import { requestPasswordReset } from "@/lib/auth-actions";

export default function Page() {
  const [state, action, pending] = useActionState(requestPasswordReset, null);
  return (
    <AuthCard title="Reset your password" subtitle="We’ll email you a link to choose a new one.">
      {state?.ok ? <Notice tone="ok">{state.message}</Notice> : (
        <form action={action} className="mt-6 flex flex-col gap-4">
          <Field label="Work email" error={state && !state.ok ? state.error : undefined}>{(p) => <Input {...p} name="email" type="email" autoComplete="email" required inputSize="lg" />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={pending}>Send reset link</Button>
        </form>
      )}
      <p className="mt-4 text-center"><Link href="/login" className="text-fg-accent hover:underline">Back to sign in</Link></p>
    </AuthCard>
  );
}
