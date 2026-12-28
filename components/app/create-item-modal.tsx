"use client";
import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Modal, Select, Checkbox } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { PriorityIcon, WorkTypeIcon } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { createWorkItem } from "@/lib/client-actions";
import { priorityNames } from "@/lib/format";
import type { SpaceFields, TypeDefaults, WorkTypeIcon as Icon } from "@/lib/data/types";

export type CreateTarget = {
  spaceId: string; key: string; name: string; kind: "scrum" | "kanban"; fields: SpaceFields; me: string;
  types: { id: string; name: string; icon: Icon; level: number; defaults: TypeDefaults }[];
  people: { id: string; displayName: string }[];
  sprints: { id: string; name: string; state: string }[];
  epics: { id: string; key: string; summary: string }[];
};

const NONE = "none";

export function CreateItemModal({ open, onOpenChange, targets, defaultSpaceKey }: {
  open: boolean; onOpenChange: (o: boolean) => void; targets: CreateTarget[]; defaultSpaceKey?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [spaceKey, setSpaceKey] = useState(defaultSpaceKey ?? targets[0]?.key ?? "");
  const t = targets.find((x) => x.key === spaceKey) ?? targets[0];
  const creatable = t?.types.filter((x) => x.level >= 0) ?? [];
  const [typeId, setTypeId] = useState<string>("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [assignee, setAssignee] = useState(NONE);
  const [priority, setPriority] = useState("3");
  const [points, setPoints] = useState("");
  // BUG-018: fields the person has set themselves aren't overwritten by a type's defaults
  const [touched, setTouched] = useState<{ assignee?: boolean; priority?: boolean; points?: boolean }>({});
  const pick = <V,>(f: "assignee" | "priority" | "points", set: (v: V) => void) => (v: V) => { setTouched((x) => ({ ...x, [f]: true })); set(v); };
  const [epic, setEpic] = useState(NONE);
  const [sprint, setSprint] = useState(NONE);
  const [another, setAnother] = useState(false);
  const [error, setError] = useState<string>();
  const summaryRef = useRef<HTMLInputElement>(null);
  const [template, setTemplate] = useState("");

  // when the dialog opens, default to the project in the URL
  const pathname = usePathname();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setTouched({});
    const m = pathname.match(/^\/s\/([^/]+)/);
    if (open && m && targets.some((x) => x.key === m[1].toUpperCase())) chooseSpace(m[1].toUpperCase());
  }
  // another project has other people, so an assignee picked for the old one doesn't carry over
  function chooseSpace(k: string) { setSpaceKey(k); setTypeId(""); setEpic(NONE); setSprint(NONE); setTouched((x) => ({ ...x, assignee: false })); }
  const effectiveType = creatable.some((x) => x.id === typeId) ? typeId : creatable.find((x) => x.name === "Task")?.id ?? creatable[0]?.id ?? "";
  // start each type from its defaults (set in Project settings); the person can still change anything
  const [prefilled, setPrefilled] = useState("");
  const prefillKey = `${t?.key}:${effectiveType}:${open}`;
  if (t && open && prefilled !== prefillKey) {
    setPrefilled(prefillKey);
    const d = creatable.find((x) => x.id === effectiveType)?.defaults ?? {};
    const who = d.assignee === "creator" ? t.me : d.assignee ?? null;
    if (!touched.assignee) setAssignee(who && t.people.some((u) => u.id === who) ? who : NONE);
    if (!touched.priority) setPriority(String(d.priority ?? 3));
    if (!touched.points) setPoints(d.points != null && t.fields.points ? String(d.points) : "");
    // a template replaces the description only if the person hasn't written their own
    if (!description.trim() || description === template) setDescription(d.description ?? "");
    setTemplate(d.description ?? "");
  }

  if (!t) {
    return (
      <Modal open={open} onOpenChange={onOpenChange} title="Create work item" size="sm">
        <p className="text-fg-muted">You don’t have a project you can add to yet. Create a project first, or ask an admin for access.</p>
      </Modal>
    );
  }
  const level = creatable.find((x) => x.id === effectiveType)?.level ?? 0;
  const ptsNum = points.trim() === "" ? null : Number(points);
  const ptsErr = ptsNum !== null && (Number.isNaN(ptsNum) || ptsNum < 0 || ptsNum > 100) ? "Use a number from 0 to 100." : undefined;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!summary.trim()) { setError("Write a summary."); summaryRef.current?.focus(); return; }
    if (ptsErr) return;
    setError(undefined);
    start(async () => {
      const r = await createWorkItem({
        spaceId: t.spaceId, typeId: effectiveType, summary, description, assigneeId: assignee === NONE ? null : assignee, priority: Number(priority),
        points: t.fields.points ? ptsNum : undefined, parentId: level === 0 && epic !== NONE ? epic : null, sprintId: sprint === NONE ? null : sprint, position: "top",
      });
      if (!r.ok) { setError(r.error); return; }
      const key = (r.data as { key: string }).key;
      toast({ tone: "success", title: `${key} created`, action: { label: "View item", onClick: () => router.push(`/browse/${key}`) } });
      setSummary(""); setPrefilled(""); setDescription(""); setTouched({});
      if (another) summaryRef.current?.focus(); else onOpenChange(false);
    });
  }

  return (
    <Modal
      open={open} onOpenChange={onOpenChange} title="Create work item" size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Checkbox label="Create another" checked={another} onCheckedChange={setAnother} />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="primary" type="submit" form="create-item" loading={pending}>Create</Button>
          </div>
        </div>
      }
    >
      <form id="create-item" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project" required>{(p) => (
            <Select id={p.id} label="Project" value={t.key} onValueChange={chooseSpace} options={targets.map((x) => ({ value: x.key, label: `${x.name} (${x.key})` }))} />
          )}</Field>
          <Field label="Work type" required>{(p) => (
            <Select id={p.id} label="Work type" value={effectiveType} onValueChange={setTypeId} options={creatable.map((x) => ({ value: x.id, label: x.name, icon: <WorkTypeIcon type={x.icon} /> }))} />
          )}</Field>
        </div>
        <Field label="Summary" required error={error}>{(p) => (
          <Input {...p} ref={summaryRef} autoFocus value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={255} placeholder="What needs doing?" />
        )}</Field>
        <Field label="Description" help="Plain text here. Add headings, lists and links after it’s created.">{(p) => (
          <Textarea {...p} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
        )}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assignee">{(p) => (
            <Select id={p.id} label="Assignee" value={assignee} onValueChange={pick("assignee", setAssignee)} options={[{ value: NONE, label: "Unassigned" }, ...t.people.map((u) => ({ value: u.id, label: u.displayName }))]} />
          )}</Field>
          <Field label="Priority">{(p) => (
            <Select id={p.id} label="Priority" value={priority} onValueChange={pick("priority", setPriority)} options={priorityNames.map((n, i) => ({ value: String(i + 1), label: n, icon: <PriorityIcon priority={(i + 1) as 1} /> }))} />
          )}</Field>
          {t.fields.points && <Field label="Story points" error={ptsErr}>{(p) => <Input {...p} inputMode="decimal" value={points} onChange={(e) => pick("points", setPoints)(e.target.value)} placeholder="e.g. 3" />}</Field>}
          {level === 0 && (
            <Field label="Epic">{(p) => (
              <Select id={p.id} label="Epic" value={epic} onValueChange={setEpic} options={[{ value: NONE, label: "None" }, ...t.epics.map((x) => ({ value: x.id, label: `${x.key} ${x.summary}` }))]} />
            )}</Field>
          )}
          {t.kind === "scrum" && level === 0 && (
            <Field label="Sprint" help="Leave empty to add it to the backlog.">{(p) => (
              <Select id={p.id} label="Sprint" value={sprint} onValueChange={setSprint} options={[{ value: NONE, label: "Backlog" }, ...t.sprints.map((x) => ({ value: x.id, label: `${x.name}${x.state === "active" ? " (active)" : ""}` }))]} />
            )}</Field>
          )}
        </div>
      </form>
    </Modal>
  );
}
