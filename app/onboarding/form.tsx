"use client";
import { useState, useTransition } from "react";
import { Columns3, ListTodo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { onboard } from "@/lib/client-actions";
import { suggestKey, KEY_RE } from "@/lib/keys";
import { cn } from "@/lib/cn";

const templates = [
  { value: "scrum", title: "Scrum", Icon: ListTodo, body: "Plan work in fixed-length sprints from a ranked backlog." },
  { value: "kanban", title: "Kanban", Icon: Columns3, body: "A continuous flow of work across a board. No sprints." },
] as const;

export function OnboardingForm({ firstName }: { firstName: string }) {
  const [orgName, setOrgName] = useState("");
  const [spaceName, setSpaceName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [kind, setKind] = useState<"scrum" | "kanban">("scrum");
  const [invites, setInvites] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const keyErr = key && !KEY_RE.test(key) ? "Use 2–10 letters or digits, starting with a letter." : undefined;

  return (
    <form
      className="rounded-md bg-bg p-6 shadow-card sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (keyErr) return;
        setError(undefined);
        start(async () => { const r = await onboard({ orgName, spaceName, key, kind, invites }); if (r && !r.ok) setError(r.error); });
      }}
    >
      <p className="text-sm text-fg-muted">Step 1 of 1</p>
      <h1 className="mt-1 text-xl font-semibold">Welcome, {firstName}. Let’s set up your team.</h1>
      <p className="mt-1 text-fg-muted">You can change all of this later in settings.</p>

      <div className="mt-6 flex flex-col gap-5">
        <Field label="Team name" required help="Usually your company or group name.">{(p) => (
          <Input {...p} value={orgName} onChange={(e) => setOrgName(e.target.value)} maxLength={80} inputSize="lg" autoFocus />
        )}</Field>

        <fieldset>
          <legend className="text-sm font-semibold text-fg-muted">How does this team work?</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {templates.map(({ value, title, Icon, body }) => (
              <label key={value} className={cn("flex cursor-pointer gap-3 rounded-md border-2 p-4 hover:bg-surface has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus", kind === value ? "border-accent bg-accent-subtle hover:bg-accent-subtle" : "border-border")}>
                <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
                <Icon className="mt-0.5 size-5 shrink-0 text-fg-accent" aria-hidden />
                <span><span className="block font-semibold">{title}</span><span className="block text-fg-muted">{body}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
          <Field label="First space" required help="A space holds one team's or one product's work.">{(p) => (
            <Input {...p} value={spaceName} placeholder="e.g. Website" maxLength={80} onChange={(e) => { setSpaceName(e.target.value); if (!keyTouched) setKey(suggestKey(e.target.value)); }} />
          )}</Field>
          <Field label="Key" required error={keyErr} help={!keyErr ? (key ? `Items will be ${key}-1, ${key}-2…` : "Prefix for item IDs") : undefined}>{(p) => (
            <Input {...p} value={key} maxLength={10} className="font-mono uppercase" onChange={(e) => { setKeyTouched(true); setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); }} />
          )}</Field>
        </div>

        <Field label="Invite teammates" help="Optional. Emails separated by commas or new lines. Free teams have up to 10 people.">{(p) => (
          <Textarea {...p} rows={3} value={invites} onChange={(e) => setInvites(e.target.value)} placeholder="sam@company.com, lena@company.com" />
        )}</Field>

        {error && <p role="alert" className="rounded-sm bg-danger-subtle px-3 py-2 text-fg-danger">{error}</p>}
        <Button type="submit" variant="primary" size="lg" loading={pending} disabled={!orgName.trim() || !spaceName.trim() || !key || !!keyErr}>
          Create team and space
        </Button>
      </div>
    </form>
  );
}
