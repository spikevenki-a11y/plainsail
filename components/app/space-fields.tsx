"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Checkbox, Select } from "@/components/ui/overlays";
import { PriorityIcon, WorkTypeIcon } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { priorityNames } from "@/lib/format";
import { setTypeDefaults, updateSpaceFields } from "@/lib/client-actions";
import type { CardField, SpaceContext, SpaceFields, TypeDefaults, WorkType } from "@/lib/data/types";

const FIELD_TEXT: Record<keyof SpaceFields, [string, string]> = {
  points: ["Story points", "Estimates for planning and sprint reports."],
  labels: ["Labels", "Free-form tags for grouping and search."],
  dueDate: ["Due date", "A deadline per item, shown on cards when you pick it below."],
};
const CARD_TEXT: Record<CardField, string> = {
  epic: "Epic", labels: "Labels", priority: "Priority", points: "Story points", assignee: "Assignee", dueDate: "Due date",
};
const CARD_ORDER: CardField[] = ["epic", "labels", "priority", "points", "assignee", "dueDate"];
const NONE = "none", CREATOR = "creator";

/** Fields, card fields and per-type defaults (fixes.md #2, #4, #5). */
export function SpaceFieldsSettings({ ctx, people }: { ctx: SpaceContext; people: { id: string; displayName: string }[] }) {
  const toast = useToast();
  const [, start] = useTransition();
  const isAdmin = ctx.role === "admin";
  const save = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => {
    const r = await fn();
    toast(r.ok ? { tone: "success", title: ok } : { tone: "error", title: "Couldn’t save that", body: r.error });
  });
  // local copy, so quick successive clicks build on each other instead of on the last server render
  const [cardList, setCardList] = useState<CardField[]>(ctx.space.cardFields);
  const cards = new Set(cardList);
  const creatable = ctx.types.filter((t) => t.level >= 0);

  return (
    <>
      <section aria-labelledby="fields-h" className="rounded-md border border-border p-5">
        <h2 id="fields-h" className="font-semibold">Fields</h2>
        <p className="mt-1 text-sm text-fg-muted">Summary, type, status, assignee, priority and epic are always there. Turn on the rest only if your team uses them. Turning one off hides it; nothing is deleted.</p>
        <ul className="mt-4 flex flex-col gap-3">
          {(Object.keys(FIELD_TEXT) as (keyof SpaceFields)[]).map((k) => (
            <li key={k} className="flex flex-col">
              <Checkbox label={FIELD_TEXT[k][0]} checked={ctx.space.fields[k]} disabled={!isAdmin}
                onCheckedChange={(c) => save(() => updateSpaceFields(ctx.space.id, { fields: { [k]: c } }), `${FIELD_TEXT[k][0]} ${c ? "turned on" : "turned off"}`)} />
              <span className="ml-6 text-sm text-fg-muted">{FIELD_TEXT[k][1]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cards-h" className="rounded-md border border-border p-5">
        <h2 id="cards-h" className="font-semibold">Board cards</h2>
        <p className="mt-1 text-sm text-fg-muted">Every card shows its summary, type and key. Pick what else it shows.</p>
        <fieldset className="mt-4" disabled={!isAdmin}>
          <legend className="sr-only">Shown on cards</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {CARD_ORDER.map((f) => (
              <Checkbox key={f} label={CARD_TEXT[f]} checked={cards.has(f)} disabled={!isAdmin}
                onCheckedChange={(c) => {
                  const next = CARD_ORDER.filter((x) => (x === f ? c : cards.has(x)));
                  setCardList(next);
                  save(() => updateSpaceFields(ctx.space.id, { cardFields: next }), `Cards ${c ? "show" : "hide"} ${CARD_TEXT[f].toLowerCase()}`);
                }} />
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="defaults-h" className="rounded-md border border-border p-5">
        <h2 id="defaults-h" className="font-semibold">Defaults for new items</h2>
        <p className="mt-1 text-sm text-fg-muted">What a new item of each type starts with. People can still change anything when they create it.</p>
        <div className="mt-4 flex flex-col gap-3">
          {creatable.map((t) => <TypeDefaultsForm key={`${t.id}:${JSON.stringify(t.defaults)}`} type={t} fields={ctx.space.fields} people={people} disabled={!isAdmin} onSave={save} />)}
        </div>
      </section>
    </>
  );
}

function TypeDefaultsForm({ type, fields, people, disabled, onSave }: {
  type: WorkType; fields: SpaceFields; people: { id: string; displayName: string }[]; disabled: boolean;
  onSave: (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => void;
}) {
  const d = type.defaults;
  const [assignee, setAssignee] = useState(d.assignee ?? NONE);
  const [priority, setPriority] = useState(String(d.priority ?? 3));
  const [points, setPoints] = useState(d.points != null ? String(d.points) : "");
  const [labels, setLabels] = useState((d.labels ?? []).join(" "));
  const [description, setDescription] = useState(d.description ?? "");
  const [err, setErr] = useState<string>();
  const summary = [
    d.assignee === CREATOR ? "assigned to whoever creates it" : d.assignee ? `assigned to ${people.find((p) => p.id === d.assignee)?.displayName ?? "someone who left"}` : null,
    d.priority && d.priority !== 3 ? `${priorityNames[d.priority - 1].toLowerCase()} priority` : null,
    d.points != null ? `${d.points} points` : null,
    d.labels?.length ? `labels ${d.labels.join(", ")}` : null,
    d.description ? "a description template" : null,
  ].filter(Boolean);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const pts = points.trim() === "" ? null : Number(points);
    if (pts !== null && (Number.isNaN(pts) || pts < 0 || pts > 100)) return setErr("Use a number from 0 to 100.");
    setErr(undefined);
    const next: TypeDefaults = {
      assignee: assignee === NONE ? null : assignee, priority: Number(priority) as TypeDefaults["priority"],
      points: pts, labels: labels.split(/[\s,]+/).filter(Boolean), description,
    };
    onSave(() => setTypeDefaults(type.id, next), `Defaults saved for ${type.name}`);
  }

  return (
    <details className="group rounded-sm border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm px-3 py-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus">
        <WorkTypeIcon type={type.icon} />
        <span className="font-semibold">{type.name}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">{summary.length ? `Starts ${summary.join(", ")}` : "No defaults"}</span>
        <span className="text-sm text-fg-accent group-open:hidden">{disabled ? "View" : "Edit"}</span>
      </summary>
      <form onSubmit={submit} className="grid gap-4 border-t border-border p-3 sm:grid-cols-2" aria-label={`Defaults for ${type.name}`}>
        <fieldset disabled={disabled} className="contents">
          <Field label="Assignee">{(p) => (
            <Select id={p.id} label={`Default assignee for ${type.name}`} disabled={disabled} value={assignee} onValueChange={setAssignee}
              options={[{ value: NONE, label: "Unassigned" }, { value: CREATOR, label: "Whoever creates it" }, ...people.map((u) => ({ value: u.id, label: u.displayName }))]} />
          )}</Field>
          <Field label="Priority">{(p) => (
            <Select id={p.id} label={`Default priority for ${type.name}`} disabled={disabled} value={priority} onValueChange={setPriority}
              options={priorityNames.map((n, i) => ({ value: String(i + 1), label: n, icon: <PriorityIcon priority={(i + 1) as 1} /> }))} />
          )}</Field>
          {fields.points && <Field label="Story points" error={err}>{(p) => <Input {...p} inputMode="decimal" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="None" />}</Field>}
          {fields.labels && <Field label="Labels" help="Separate with spaces.">{(p) => <Input {...p} value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="None" maxLength={400} />}</Field>}
          <Field label="Description template" help="Filled in when someone creates this type and hasn’t written a description." className="sm:col-span-2">{(p) => (
            <Textarea {...p} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder={type.level === 0 && type.icon === "bug" ? "e.g. Steps to reproduce, what you expected, what happened" : "None"} />
          )}</Field>
          {!disabled && <div className="sm:col-span-2"><Button type="submit" variant="primary">Save defaults</Button></div>}
        </fieldset>
      </form>
    </details>
  );
}
