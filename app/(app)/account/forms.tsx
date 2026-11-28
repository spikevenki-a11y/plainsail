"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/app/auth-card";
import { deleteAccount, signOut, updateProfile } from "@/lib/auth-actions";

export function AccountForms({ settings, timeZones, canChangePassword }: { settings: { displayName: string; email: string; timeZone: string; emailNotifications: boolean }; timeZones: string[]; canChangePassword: boolean }) {
  const [pState, pAction, pPending] = useActionState(updateProfile, null);
  const [dState, dAction, dPending] = useActionState(deleteAccount, null);
  const [confirm, setConfirm] = useState("");
  const router = useRouter();
  // show the saved values: React resets the form after the action, so fetch fresh defaults
  useEffect(() => { if (pState?.ok) router.refresh(); }, [pState, router]);
  return (
    <div className="mx-auto w-full max-w-[640px] px-4 py-6 sm:px-6">
      <h1 className="text-lg font-semibold">Account</h1>

      <section aria-labelledby="profile-h" className="mt-6 rounded-md border border-border p-5">
        <h2 id="profile-h" className="font-semibold">Profile</h2>
        <form key={`${settings.displayName}|${settings.timeZone}|${settings.emailNotifications}`} action={pAction} className="mt-4 flex flex-col gap-4">
          <Field label="Name">{(p) => <Input {...p} name="displayName" defaultValue={settings.displayName} maxLength={80} required />}</Field>
          <Field label="Email" help={canChangePassword ? "Your sign-in address. Contact support to change it." : undefined}>{(p) => <Input {...p} value={settings.email} readOnly disabled />}</Field>
          <Field label="Time zone" help="Dates and email digests use this.">{(p) => (
            <select {...p} name="timeZone" defaultValue={settings.timeZone} className="h-control-height-md w-full rounded-sm border border-border-input bg-bg px-2">
              {timeZones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </select>
          )}</Field>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="emailNotifications" defaultChecked={settings.emailNotifications} className="mt-1 size-4 accent-[var(--c-accent)]" />
            <span><span className="block">Email me about mentions, assignments and comments</span><span className="block text-sm text-fg-muted">Sent as a short digest, at most every few minutes.</span></span>
          </label>
          {pState && <Notice tone={pState.ok ? "ok" : "err"}>{pState.ok ? pState.message : pState.error}</Notice>}
          <div><Button type="submit" variant="primary" loading={pPending}>Save</Button></div>
        </form>
      </section>

      <section aria-labelledby="security-h" className="mt-6 rounded-md border border-border p-5">
        <h2 id="security-h" className="font-semibold">Sign-in and security</h2>
        {canChangePassword && <p className="mt-2"><Link href="/forgot-password" className="text-fg-accent hover:underline">Change password</Link> (we’ll email you a link)</p>}
        <form action={signOut} className="mt-4">
          <input type="hidden" name="scope" value="global" />
          <Button type="submit">Sign out on every device</Button>
          <p className="mt-1 text-sm text-fg-muted">Use this if you signed in on a shared or lost device.</p>
        </form>
      </section>

      <section aria-labelledby="danger-h" className="mt-6 rounded-md border border-danger p-5">
        <h2 id="danger-h" className="font-semibold text-fg-danger">Delete account</h2>
        <p className="mt-2 text-fg-muted">This permanently deletes your account. Teams where you’re the only member are deleted with all their work. In other teams, your items and comments stay but show “Former member”. This can’t be undone.</p>
        <form action={dAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Type DELETE to confirm" className="flex-1" error={dState && !dState.ok ? dState.error : undefined}>{(p) => <Input {...p} name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />}</Field>
          <Button type="submit" variant="danger" loading={dPending} disabled={confirm !== "DELETE"} className="sm:mb-0">Delete my account</Button>
        </form>
      </section>
    </div>
  );
}
