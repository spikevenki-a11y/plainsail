"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Lock, Globe, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Badge } from "@/components/ui/display";
import { Button, IconButton, buttonStyles } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/overlays";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { Notice } from "@/components/app/auth-card";
import { ScreenHeader } from "./screen-bits";
import { SpaceFieldsSettings } from "./space-fields";
import { setSpaceRole, updateSpaceSettings } from "@/lib/client-actions";
import type { SpaceContext, SpaceRole, User, OrgRole } from "@/lib/data/types";

type Person = User & { orgRole: OrgRole; spaceRole: SpaceRole | null; source: "team" | "space" | "open" | "none" };
const roleText: Record<SpaceRole, string> = { admin: "Admin", member: "Member", viewer: "Viewer" };
const roleHelp: Record<SpaceRole, string> = { admin: "Settings, sprints, people", member: "Create and edit work", viewer: "Read only" };
const NONE = "none";

export function SpaceSettings({ ctx, people, me }: { ctx: SpaceContext; people: Person[]; me: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const isAdmin = ctx.role === "admin";
  const [name, setName] = useState(ctx.space.name);
  const [nameErr, setNameErr] = useState<string>();
  const base = `/s/${ctx.space.key}`;
  const withAccess = people.filter((p) => p.spaceRole);
  const without = people.filter((p) => !p.spaceRole);
  const [addWho, setAddWho] = useState(NONE);
  const [addRole, setAddRole] = useState<SpaceRole>("member");

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => {
    const r = await fn();
    toast(r.ok ? { tone: "success", title: ok } : { tone: "error", title: "Couldn’t save that", body: r.error });
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ScreenHeader crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]} title="Project settings" />
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 py-6 sm:px-6">
        {!isAdmin && <Notice tone="info">Only project admins can change these settings. You’re {ctx.role === "viewer" ? "a viewer" : "a member"} here.</Notice>}

        <section aria-labelledby="details-h" className="rounded-md border border-border p-5">
          <h2 id="details-h" className="font-semibold">Details</h2>
          <form className="mt-4 grid gap-4 sm:grid-cols-[1fr_160px]" onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setNameErr("Give the project a name.");
            setNameErr(undefined);
            act(() => updateSpaceSettings(ctx.space.id, { name }), "Name saved");
          }}>
            <Field label="Name" error={nameErr}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} disabled={!isAdmin} />}</Field>
            <Field label="Key" help="Can’t be changed: it’s part of every item’s ID.">{(p) => <Input {...p} value={ctx.space.key} readOnly disabled className="font-mono" />}</Field>
            {isAdmin && <div><Button type="submit" variant="primary" loading={pending} disabled={name === ctx.space.name}>Save name</Button></div>}
          </form>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Project lead" help="Shown on the Projects list. Doesn’t change permissions.">{(p) => (
              <Select id={p.id} label="Project lead" disabled={!isAdmin} value={ctx.space.leadId ?? NONE}
                onValueChange={(v) => act(() => updateSpaceSettings(ctx.space.id, { leadId: v === NONE ? null : v }), "Lead updated")}
                options={[{ value: NONE, label: "No lead" }, ...people.filter((x) => x.orgRole !== "guest").map((x) => ({ value: x.id, label: x.displayName }))]} />
            )}</Field>
          </div>
          <fieldset className="mt-5" disabled={!isAdmin}>
            <legend className="text-sm font-semibold text-fg-muted">Who can see this project</legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {(["open", "private"] as const).map((a) => (
                <label key={a} className={cn("flex cursor-pointer gap-3 rounded-md border-2 p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus", ctx.space.access === a ? "border-accent bg-accent-subtle" : "border-border hover:bg-surface", !isAdmin && "cursor-default opacity-80")}>
                  <input type="radio" name="access" className="sr-only" checked={ctx.space.access === a}
                    onChange={() => act(() => updateSpaceSettings(ctx.space.id, { access: a }), a === "open" ? "Project is open to the team" : "Project is private")} />
                  {a === "open" ? <Globe className="mt-0.5 size-5 shrink-0 text-fg-accent" aria-hidden /> : <Lock className="mt-0.5 size-5 shrink-0 text-fg-accent" aria-hidden />}
                  <span><span className="block font-semibold">{a === "open" ? "Everyone in the team" : "Only people added here"}</span>
                    <span className="block text-sm text-fg-muted">{a === "open" ? "Team members can view and edit. Guests need to be added." : "Team admins always have access."}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section aria-labelledby="flow-h" className="rounded-md border border-border p-5">
          <h2 id="flow-h" className="font-semibold">Board and workflow</h2>
          <p className="mt-1 text-sm text-fg-muted">Choose the statuses work goes through, and the columns that show them.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`${base}/settings/workflow`} className={buttonStyles()}>Workflow</Link>
            <Link href={`${base}/board/settings`} className={buttonStyles()}>Board settings</Link>
          </div>
        </section>

        <SpaceFieldsSettings ctx={ctx} people={people.filter((p) => p.spaceRole === "admin" || p.spaceRole === "member").map((p) => ({ id: p.id, displayName: p.displayName }))} />

        <section aria-labelledby="people-h" className="rounded-md border border-border p-5">
          <h2 id="people-h" className="font-semibold">People and roles</h2>
          <p className="mt-1 text-fg-muted">{withAccess.length} {withAccess.length === 1 ? "person has" : "people have"} access. {Object.entries(roleHelp).map(([r, h]) => `${roleText[r as SpaceRole]}: ${h.toLowerCase()}`).join(" · ")}.</p>
          {isAdmin && without.length > 0 && (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <Field label="Add someone from the team" className="flex-1">{(p) => (
                <Select id={p.id} label="Add someone from the team" value={addWho} onValueChange={setAddWho} placeholder="Choose a person"
                  options={[{ value: NONE, label: "Choose a person" }, ...without.map((x) => ({ value: x.id, label: `${x.displayName}${x.orgRole === "guest" ? " (guest)" : ""}` }))]} />
              )}</Field>
              <div className="sm:w-36">
                <Field label="Role">{(p) => <Select id={p.id} label="Role" value={addRole} onValueChange={(v) => setAddRole(v as SpaceRole)} options={(["admin", "member", "viewer"] as const).map((r) => ({ value: r, label: roleText[r] }))} />}</Field>
              </div>
              <Button variant="primary" disabled={addWho === NONE} loading={pending}
                onClick={() => { const who = without.find((x) => x.id === addWho); act(() => setSpaceRole(ctx.space.id, addWho, addRole), `${who?.displayName} added as ${roleText[addRole].toLowerCase()}`); setAddWho(NONE); }}>Add</Button>
            </div>
          )}
          <div className="mt-4">
            <Table label="People with access">
              <thead><tr><Th>Name</Th><Th>Role</Th><Th className="max-sm:hidden">Why</Th><Th className="w-12"><span className="sr-only">Remove</span></Th></tr></thead>
              <tbody>
                {withAccess.map((x) => {
                  const locked = !isAdmin || x.source === "team";
                  return (
                    <Tr key={x.id}>
                      <Td><span className="flex min-w-0 items-center gap-2"><Avatar name={x.displayName} size={32} /><span className="min-w-0"><span className="block truncate">{x.displayName}{x.id === me && <> <Badge>You</Badge></>}</span><span className="block truncate text-sm text-fg-muted">{x.email}</span></span></span></Td>
                      <Td className="w-40">
                        {locked ? <span>{roleText[x.spaceRole!]}</span> : (
                          <Select label={`Role for ${x.displayName}`} size="sm" value={x.spaceRole!} onValueChange={(v) => act(() => setSpaceRole(ctx.space.id, x.id, v as SpaceRole), `${x.displayName} is now ${roleText[v as SpaceRole].toLowerCase()}`)}
                            options={(["admin", "member", "viewer"] as const).map((r) => ({ value: r, label: roleText[r] }))} />
                        )}
                      </Td>
                      <Td className="max-sm:hidden text-sm text-fg-muted">{x.source === "team" ? `Team ${x.orgRole}` : x.source === "open" ? "Open project, team member" : "Added to this project"}</Td>
                      <Td>{isAdmin && x.source === "space" && (
                        <IconButton label={`Remove ${x.displayName} from this project`} icon={<Trash2 />} size="sm"
                          onClick={() => act(() => setSpaceRole(ctx.space.id, x.id, null), ctx.space.access === "open" && x.orgRole === "member" ? `${x.displayName}’s role reset to member (open project)` : `${x.displayName} removed`)} />
                      )}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </section>
      </div>
    </div>
  );
}
