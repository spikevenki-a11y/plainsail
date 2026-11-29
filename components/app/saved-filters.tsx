"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Bookmark, Trash2, Users } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { deleteFilter, saveFilter } from "@/lib/client-actions";
import type { SavedFilter } from "@/lib/data/pg";

export function SaveFilterButton({ query }: { query: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  if (!query.trim()) return null;
  if (!open) return <Button onClick={() => setOpen(true)}><Bookmark className="size-4" aria-hidden /> Save this search</Button>;
  return (
    <form className="flex w-full flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-end" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await saveFilter({ name, query, shared });
        if (!r.ok) return setErr(r.error);
        toast({ tone: "success", title: `Saved “${name.trim()}”`, body: shared ? "Everyone in your team can use it." : "Only you can see it." });
        setOpen(false); setName(""); setErr(undefined);
      });
    }}>
      <Field label="Filter name" className="flex-1" error={err}>{(p) => <Input {...p} autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. My open bugs" />}</Field>
      <div className="sm:mb-1.5"><Checkbox label="Share with my team" checked={shared} onCheckedChange={setShared} /></div>
      <div className="flex gap-2"><Button type="submit" variant="primary" loading={pending}>Save</Button><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </form>
  );
}

export function SavedFilterList({ filters, current }: { filters: SavedFilter[]; current: string }) {
  const toast = useToast();
  const [, start] = useTransition();
  if (!filters.length) return <p className="text-sm text-fg-subtle">No saved filters yet. Run a search and save it to come back to it in one click.</p>;
  return (
    <ul className="flex flex-col gap-0.5" aria-label="Saved filters">
      {filters.map((f) => {
        const on = f.query.trim() === current.trim();
        return (
          <li key={f.id} className="group flex items-center gap-1">
            <Link href={`/search?q=${encodeURIComponent(f.query)}`} aria-current={on || undefined} title={f.query}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-surface-hover ${on ? "bg-accent-subtle font-semibold text-fg-accent" : ""}`}>
              {f.shared ? <Users className="size-4 shrink-0 text-fg-muted" aria-label="Shared with the team" /> : <Bookmark className="size-4 shrink-0 text-fg-muted" aria-hidden />}
              <span className="truncate">{f.name}</span>
              {!f.mine && <span className="ml-auto shrink-0 text-xs text-fg-subtle">{f.ownerName}</span>}
            </Link>
            {f.mine && <IconButton label={`Delete the filter ${f.name}`} icon={<Trash2 />} size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              onClick={() => start(async () => { const r = await deleteFilter(f.id); toast(r.ok ? { tone: "info", title: `Deleted “${f.name}”` } : { tone: "error", title: "Couldn’t delete", body: r.error }); })} />}
          </li>
        );
      })}
    </ul>
  );
}
