"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { inviteMembers } from "@/lib/client-actions";

export function InviteForm({ orgId, paidPlan = false }: { orgId: string; paidPlan?: boolean }) {
  const toast = useToast();
  const [emails, setEmails] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div>
    <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await inviteMembers(orgId, emails);
        if (!r.ok) return setErr(r.error);
        const d = r.data as { invited: number; skipped: string[]; emailFailed: string[] };
        setErr(d.skipped.length ? `Not invited: ${d.skipped.join("; ")}` : undefined);
        const emailed = d.invited - d.emailFailed.length;
        if (emailed > 0) toast({ tone: "success", title: `${emailed} ${emailed === 1 ? "invite" : "invites"} sent`, body: "They join as soon as they sign up with that address." });
        if (d.emailFailed.length) toast({ tone: "error", title: "Some invite emails didn’t send", body: `${d.emailFailed.join(", ")} can still join by signing up with that address. Try sending again later.` });
        if (d.invited) setEmails("");
      });
    }}>
      <Field label="Invite by email" className="flex-1" error={err} help="Separate several addresses with commas.">{(p) => <Input {...p} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="name@company.com" />}</Field>
      <Button type="submit" variant="primary" loading={pending} disabled={!emails.trim()} className="sm:mb-6">Send invites</Button>
    </form>
    {paidPlan && <p className="mt-2 text-sm text-fg-muted">Each person who joins adds one seat to your plan, charged for the rest of this billing period. Seats drop again when people leave.</p>}
    </div>
  );
}
