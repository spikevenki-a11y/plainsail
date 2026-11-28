"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { AuthCard } from "@/components/app/auth-card";
import { updatePassword } from "@/lib/auth-actions";

export default function Page() {
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <AuthCard title="Choose a new password" subtitle="You’ll be signed out on your other devices.">
      <form action={action} className="mt-6 flex flex-col gap-4">
        <Field label="New password" help="At least 10 characters.">{(p) => <Input {...p} name="password" type="password" autoComplete="new-password" minLength={10} required inputSize="lg" />}</Field>
        <Field label="Type it again" error={state && !state.ok ? state.error : undefined}>{(p) => <Input {...p} name="confirm" type="password" autoComplete="new-password" required inputSize="lg" />}</Field>
        <Button type="submit" variant="primary" size="lg" loading={pending}>Save password</Button>
      </form>
    </AuthCard>
  );
}
