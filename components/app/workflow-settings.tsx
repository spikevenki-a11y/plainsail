"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { StatusLozenge } from "@/components/ui/display";
import { Button, IconButton, buttonStyles } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Checkbox, Modal, Select } from "@/components/ui/overlays";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { Notice } from "@/components/app/auth-card";
import { ScreenHeader } from "./screen-bits";
import { addColumn, addStatus, deleteColumn, deleteStatus, reorderColumns, reorderStatuses, saveTransitions, setStatusColumn, updateColumn, updateStatus } from "@/lib/client-actions";
import type { SpaceContext, Status, StatusCategory } from "@/lib/data/types";

const groups: { value: StatusCategory; label: string }[] = [{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }, { value: "done", label: "Done" }];
const NONE = "none";
type Res = { ok: boolean; error?: string };

function useSave() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<Res>, ok: string, then?: () => void) => start(async () => {
    const r = await fn();
    toast(r.ok ? { tone: "success", title: ok } : { tone: "error", title: "Couldn’t save that", body: r.error });
    if (r.ok) then?.();
  });
  return { act, pending };
}
/** InlineEdit keeps the box open and shows the reason when this throws. */
const orThrow = async (p: Promise<Res>) => { const r = await p; if (!r.ok) throw new Error(r.error); };
const swap = (ids: string[], i: number, by: -1 | 1) => { const n = [...ids]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n; };

function MoveButtons({ name, i, n, ids, onMove }: { name: string; i: number; n: number; ids: string[]; onMove: (ids: string[]) => void }) {
  return <>
    <IconButton label={`Move ${name} up`} icon={<ArrowUp />} size="sm" disabled={i === 0} onClick={() => onMove(swap(ids, i, -1))} />
    <IconButton label={`Move ${name} down`} icon={<ArrowDown />} size="sm" disabled={i === n - 1} onClick={() => onMove(swap(ids, i, 1))} />
  </>;
}
function Page({ ctx, title, other, children }: { ctx: SpaceContext; title: string; other: { href: string; label: string }; children: React.ReactNode }) {
  const base = `/s/${ctx.space.key}`;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ScreenHeader crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }, { href: `${base}/settings`, label: "Project settings" }]} title={title}
        actions={<Link href={other.href} className={buttonStyles({ variant: "ghost" })}>{other.label}</Link>} />
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 py-6 sm:px-6">
        {ctx.role !== "admin" && <Notice tone="info">Only project admins can change these settings.</Notice>}
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- S18 workflow
export function WorkflowSettings({ ctx, counts }: { ctx: SpaceContext; counts: Record<string, number> }) {
  const { act, pending } = useSave();
  const isAdmin = ctx.role === "admin";
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StatusCategory>("in_progress");
  const [err, setErr] = useState<string>();
  const [removing, setRemoving] = useState<Status | null>(null);
  const ids = ctx.statuses.map((s) => s.id);
  const rulesKey = JSON.stringify([ids, ctx.space.enforceTransitions, ctx.transitions]);
  return (
    <Page ctx={ctx} title="Workflow" other={{ href: `/s/${ctx.space.key}/board/settings`, label: "Board settings" }}>
      <section aria-labelledby="st-h" className="rounded-md border border-border p-5">
        <h2 id="st-h" className="font-semibold">Statuses</h2>
        <p className="mt-1 text-sm text-fg-muted">The steps work goes through. The group decides what counts as finished in sprints and reports.</p>
        <div className="mt-4">
          <Table label="Statuses">
            <thead><tr><Th>Name</Th><Th>Group</Th><Th className="max-sm:hidden">Items</Th>{isAdmin && <Th className="w-28"><span className="sr-only">Actions</span></Th>}</tr></thead>
            <tbody>
              {ctx.statuses.map((s, i) => (
                <Tr key={s.id}>
                  <Td><InlineEdit label={`Name of ${s.name}`} value={s.name} readOnly={!isAdmin} onSave={(v) => orThrow(updateStatus(s.id, { name: v }))} /></Td>
                  <Td className="w-40">{isAdmin
                    ? <Select label={`Group for ${s.name}`} size="sm" value={s.category} options={groups} onValueChange={(v) => act(() => updateStatus(s.id, { category: v as StatusCategory }), `${s.name} moved to ${groups.find((g) => g.value === v)?.label}`)} />
                    : <StatusLozenge name={groups.find((g) => g.value === s.category)!.label} category={s.category} />}</Td>
                  <Td className="tabular-nums max-sm:hidden">{counts[s.id] ?? 0}</Td>
                  {isAdmin && <Td><span className="flex justify-end">
                    <MoveButtons name={s.name} i={i} n={ids.length} ids={ids} onMove={(n) => act(() => reorderStatuses(ctx.space.id, n), "Order saved")} />
                    <IconButton label={`Delete ${s.name}`} icon={<Trash2 />} size="sm" onClick={() => setRemoving(s)} />
                  </span></Td>}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
        {isAdmin && (
          <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setErr("Name the status.");
            setErr(undefined);
            act(() => addStatus(ctx.space.id, { name, category }), `${name.trim()} added`, () => setName(""));
          }}>
            <Field label="New status" error={err} className="flex-1">{(p) => <Input {...p} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ready to ship" />}</Field>
            <div className="sm:w-40"><Field label="Group">{(p) => <Select id={p.id} label="Group for the new status" value={category} onValueChange={(v) => setCategory(v as StatusCategory)} options={groups} />}</Field></div>
            <Button type="submit" variant="primary" loading={pending}>Add status</Button>
          </form>
        )}
      </section>
      <Rules key={rulesKey} ctx={ctx} />
      {removing && <DeleteStatus status={removing} count={counts[removing.id] ?? 0} others={ctx.statuses.filter((s) => s.id !== removing.id)} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

function DeleteStatus({ status, count, others, onClose }: { status: Status; count: number; others: Status[]; onClose: () => void }) {
  const { act, pending } = useSave();
  const [to, setTo] = useState((others.find((s) => s.category === status.category) ?? others[0])?.id ?? "");
  return (
    <Modal open size="sm" onOpenChange={(o) => !o && onClose()} title={`Delete ${status.name}?`} description={count ? `${count} ${count === 1 ? "item is" : "items are"} in this status and will move to the one you pick.` : "No items are in this status."}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={pending} onClick={() => act(() => deleteStatus(status.id, count ? to : null), `${status.name} deleted`, onClose)}>Delete status</Button></>}>
      {count > 0 && <Field label="Move items to">{(p) => <Select id={p.id} label="Move items to" value={to} onValueChange={setTo} options={others.map((s) => ({ value: s.id, label: s.name }))} />}</Field>}
    </Modal>
  );
}

function Rules({ ctx }: { ctx: SpaceContext }) {
  const { act, pending } = useSave();
  const isAdmin = ctx.role === "admin", list = ctx.statuses;
  const every = () => list.flatMap((a) => list.filter((b) => b !== a).map((b) => `${a.id}>${b.id}`));
  const [on, setOn] = useState(ctx.space.enforceTransitions);
  // nothing chosen yet: start with every move allowed, so turning this on never locks work in place
  const [allowed, setAllowed] = useState(() => new Set(ctx.transitions.length ? every().filter((k) => { const [f, t] = k.split(">"); return ctx.transitions.some((x) => x.to === t && (x.from === null || x.from === f)); }) : every()));
  const toggle = (k: string, c: boolean) => setAllowed((s) => { const n = new Set(s); if (c) n.add(k); else n.delete(k); return n; });
  const stuck = on ? list.filter((s) => !list.some((t) => allowed.has(`${s.id}>${t.id}`))) : [];
  return (
    <section aria-labelledby="rules-h" className="rounded-md border border-border p-5">
      <h2 id="rules-h" className="font-semibold">Allowed moves</h2>
      <p className="mt-1 text-sm text-fg-muted">By default anything can move anywhere. Restrict this only if your team needs a fixed path.</p>
      <div className="mt-4"><Checkbox label="Only allow the moves ticked below" checked={on} disabled={!isAdmin} onCheckedChange={setOn} /></div>
      {on && (
        <div className="mt-4">
          <Table label="Allowed moves">
            <thead><tr><Th>From ↓ to →</Th>{list.map((t) => <Th key={t.id} className="text-center">{t.name}</Th>)}</tr></thead>
            <tbody>
              {list.map((f) => (
                <Tr key={f.id}>
                  <Td className="font-medium">{f.name}</Td>
                  {list.map((t) => <Td key={t.id} className="text-center">{f === t ? <span className="text-fg-muted" aria-label="Same status">–</span>
                    : <Checkbox hideLabel label={`${f.name} to ${t.name}`} checked={allowed.has(`${f.id}>${t.id}`)} disabled={!isAdmin} onCheckedChange={(c) => toggle(`${f.id}>${t.id}`, c)} />}</Td>)}
                </Tr>
              ))}
            </tbody>
          </Table>
          {stuck.length > 0 && <p className="mt-2 text-sm text-fg-warning">Items can’t leave {stuck.map((s) => s.name).join(", ")}.</p>}
        </div>
      )}
      {isAdmin && <Button variant="primary" className="mt-4" loading={pending} onClick={() => act(() => saveTransitions(ctx.space.id, on, [...allowed].map((k) => k.split(">") as [string, string])), on ? "Allowed moves saved" : "Any move is allowed")}>Save moves</Button>}
    </section>
  );
}

// ---------------------------------------------------------------- S17 board settings
export function BoardSettings({ ctx }: { ctx: SpaceContext }) {
  const { act, pending } = useSave();
  const isAdmin = ctx.role === "admin";
  const [name, setName] = useState("");
  const [err, setErr] = useState<string>();
  const ids = ctx.columns.map((c) => c.id);
  const columnOf = (s: Status) => ctx.columns.find((c) => c.statusIds.includes(s.id));
  async function saveLimit(id: string, v: string) {
    const n = v.trim() === "" ? null : Number(v);
    await orThrow(updateColumn(id, { wipMax: n }));
  }
  return (
    <Page ctx={ctx} title="Board settings" other={{ href: `/s/${ctx.space.key}/settings/workflow`, label: "Workflow" }}>
      <section aria-labelledby="col-h" className="rounded-md border border-border p-5">
        <h2 id="col-h" className="font-semibold">Columns</h2>
        <p className="mt-1 text-sm text-fg-muted">Shown left to right on the board. A column over its limit is highlighted; work can still be added to it.</p>
        <div className="mt-4">
          <Table label="Columns">
            <thead><tr><Th>Name</Th><Th>Limit</Th><Th className="max-sm:hidden">Statuses</Th>{isAdmin && <Th className="w-28"><span className="sr-only">Actions</span></Th>}</tr></thead>
            <tbody>
              {ctx.columns.map((c, i) => (
                <Tr key={c.id}>
                  <Td><InlineEdit label={`Name of ${c.name}`} value={c.name} readOnly={!isAdmin} onSave={(v) => orThrow(updateColumn(c.id, { name: v }))} /></Td>
                  <Td className="w-32"><InlineEdit label={`Limit for ${c.name}`} value={c.wipMax == null ? "" : String(c.wipMax)} placeholder="No limit" readOnly={!isAdmin} onSave={(v) => saveLimit(c.id, v)} /></Td>
                  <Td className="text-fg-muted max-sm:hidden">{ctx.statuses.filter((s) => c.statusIds.includes(s.id)).map((s) => s.name).join(", ") || "None"}</Td>
                  {isAdmin && <Td><span className="flex justify-end">
                    <MoveButtons name={c.name} i={i} n={ids.length} ids={ids} onMove={(n) => act(() => reorderColumns(ctx.space.id, n), "Order saved")} />
                    <IconButton label={`Delete ${c.name}`} icon={<Trash2 />} size="sm" onClick={() => act(() => deleteColumn(c.id), `${c.name} deleted`)} />
                  </span></Td>}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
        {isAdmin && (
          <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setErr("Name the column.");
            setErr(undefined);
            act(() => addColumn(ctx.space.id, name), `${name.trim()} added`, () => setName(""));
          }}>
            <Field label="New column" error={err} className="flex-1">{(p) => <Input {...p} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
            <Button type="submit" variant="primary" loading={pending}>Add column</Button>
          </form>
        )}
      </section>
      <section aria-labelledby="map-h" className="rounded-md border border-border p-5">
        <h2 id="map-h" className="font-semibold">Where each status goes</h2>
        <p className="mt-1 text-sm text-fg-muted">Items in a status that isn’t on the board still show in the list and in search.</p>
        <ul className="mt-4 flex flex-col gap-3">
          {ctx.statuses.map((s) => (
            <li key={s.id} className="grid grid-cols-2 items-center gap-3 sm:grid-cols-[1fr_16rem]">
              <span><StatusLozenge name={s.name} category={s.category} /></span>
              <Select label={`Column for ${s.name}`} disabled={!isAdmin} value={columnOf(s)?.id ?? NONE}
                onValueChange={(v) => act(() => setStatusColumn(s.id, v === NONE ? null : v), v === NONE ? `${s.name} is off the board` : `${s.name} now shows in ${ctx.columns.find((c) => c.id === v)?.name}`)}
                options={[...ctx.columns.map((c) => ({ value: c.id, label: c.name })), { value: NONE, label: "Not on the board" }]} />
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
