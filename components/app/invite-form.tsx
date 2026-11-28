"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { inviteMembers } from "@/lib/client-actions";

export function InviteForm({ orgId }: { orgId: string }) {
  const toast = useToast();
  const [emails, setEmails] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await inviteMembers(orgId, emails);
        if (!r.ok) return setErr(r.error);
        const d = r.data as { invited: number; skipped: string[] };
        setErr(d.skipped.length ? `Not invited: ${d.skipped.join("; ")}` : undefined);
        if (d.invited) { toast({ tone: "success", title: `${d.invited} ${d.invited === 1 ? "invite" : "invites"} sent`, body: "Email sending arrives with the backend. They can sign up with that address to join." }); setEmails(""); }
      });
    }}>
      <Field label="Invite by email" className="flex-1" error={err} help="Separate several addresses with commas.">{(p) => <Input {...p} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="name@company.com" />}</Field>
      <Button type="submit" variant="primary" loading={pending} disabled={!emails.trim()} className="sm:mb-6">Send invites</Button>
    </form>
  );
}
