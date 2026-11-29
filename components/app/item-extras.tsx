"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { FileText, Link2, Paperclip, Plus, Trash2, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Input } from "@/components/ui/field";
import { StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { Select } from "@/components/ui/overlays";
import { RelTime } from "@/components/ui/time";
import { useToast } from "@/components/ui/toast";
import { ALLOWED_TYPES, MAX_BYTES, formatBytes, isImage } from "@/lib/attachment-rules";
import { addLink, confirmAttachment, deleteAttachment, removeLink, requestAttachmentUpload, searchItems } from "@/lib/client-actions";
import type { ItemDetail, LinkKind } from "@/lib/data/types";

const EXT_TYPES: Record<string, string> = { md: "text/markdown", csv: "text/csv", txt: "text/plain", json: "application/json" };
const mimeOf = (f: File) => f.type || EXT_TYPES[f.name.split(".").pop()?.toLowerCase() ?? ""] || "application/octet-stream";

export function Attachments({ detail, readOnly }: { detail: ItemDetail; readOnly: boolean }) {
  const { item, attachments } = detail;
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const headingId = `att-${item.id}`;

  async function upload(file: File) {
    const mime = mimeOf(file);
    if (!ALLOWED_TYPES[mime]) return toast({ tone: "error", title: `Can't attach ${file.name}`, body: "That file type isn't supported. Images, PDFs, text and Office files work." });
    if (file.size > MAX_BYTES) return toast({ tone: "error", title: `Can't attach ${file.name}`, body: `Files can be up to ${formatBytes(MAX_BYTES)}. This one is ${formatBytes(file.size)}.` });
    if (file.size === 0) return toast({ tone: "error", title: `Can't attach ${file.name}`, body: "The file is empty." });
    setBusy(file.name);
    try {
      const r = await requestAttachmentUpload(item.id, { filename: file.name, size: file.size, mime });
      if (!r.ok) return toast({ tone: "error", title: `Can't attach ${file.name}`, body: r.error });
      const put = await fetch(r.data.url, { method: "PUT", headers: { ...r.data.headers, "content-type": mime }, body: file }).catch(() => null);
      if (!put || !put.ok) return toast({ tone: "error", title: `Upload of ${file.name} failed`, body: put ? "The storage service refused the file. Try again." : "Couldn’t reach the server. Check your connection and try again." });
      const c = await confirmAttachment(item.id, { key: r.data.key, ticket: r.data.ticket, filename: file.name, size: file.size, mime });
      if (!c.ok) return toast({ tone: "error", title: `Can't attach ${file.name}`, body: c.error });
      toast({ tone: "success", title: `Attached ${file.name}` });
    } finally { setBusy(null); }
  }

  const [over, setOver] = useState(false);
  // paste a screenshot anywhere on the item (but not into a text field)
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void (async () => { for (const f of files) await upload(f.name && f.name !== "image.png" ? f : new File([f], `pasted-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`, { type: f.type })); })();
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  async function pick(files: FileList | null) {
    for (const f of Array.from(files ?? [])) await upload(f);
    if (input.current) input.current.value = "";
  }

  return (
    <section className={cn("mt-5 rounded-sm", over && "outline-2 outline-dashed outline-focus bg-accent-subtle")} aria-labelledby={headingId}
      onDragOver={readOnly ? undefined : (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); } }}
      onDragLeave={readOnly ? undefined : (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={readOnly ? undefined : (e) => { e.preventDefault(); setOver(false); void pick(e.dataTransfer.files); }}>
      <div className="flex items-center gap-2 px-2">
        <h2 id={headingId} className="text-sm font-semibold text-fg-muted">Attachments{attachments.length > 0 && <span className="ml-1 font-normal">({attachments.length})</span>}</h2>
        {!readOnly && (
          <>
            <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files)} data-testid="attach-input" />
            <Button size="sm" variant="ghost" className="ml-auto" disabled={!!busy} onClick={() => input.current?.click()}><Paperclip className="size-4" aria-hidden />
              {busy ? `Uploading ${busy.length > 24 ? busy.slice(0, 22) + "…" : busy}` : "Attach"}
            </Button>
          </>
        )}
      </div>
      {attachments.length === 0 ? (
        <p className="px-2 py-2 text-fg-subtle">{readOnly ? "No files attached." : "No files yet. Drop or paste screenshots, logs or specs here, up to 25 MB each."}</p>
      ) : (
        <ul className="mt-2 grid gap-2 px-2 sm:grid-cols-2">
          {attachments.map((a) => {
            const href = `/api/attachments/${a.id}`;
            return (
              <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-sm border border-border p-2">
                {isImage(a.mimeType) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={href} alt="" className="size-10 shrink-0 rounded-sm border border-border object-cover" loading="lazy" />
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-sunken text-fg-muted" aria-hidden><FileText className="size-5" /></span>
                )}
                <div className="min-w-0 flex-1">
                  <a href={isImage(a.mimeType) ? href : `${href}?download=1`} target={isImage(a.mimeType) ? "_blank" : undefined} rel="noopener" className="block truncate hover:underline" title={a.filename}>{a.filename}</a>
                  <p className="truncate text-sm text-fg-subtle">{formatBytes(a.sizeBytes)} · {a.uploader ?? "Someone"} · <RelTime iso={a.createdAt} /></p>
                </div>
                {!readOnly && (
                  <IconButton label={`Delete ${a.filename}`} size="sm" icon={<Trash2 />}
                    onClick={() => start(async () => { const r = await deleteAttachment(a.id); toast(r.ok ? { tone: "info", title: `Removed ${a.filename}` } : { tone: "error", title: "Couldn't remove the file", body: r.error }); })} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const OUTWARD: Record<LinkKind, string> = { blocks: "blocks", relates: "relates to", duplicates: "duplicates", clones: "clones" };
const INWARD: Record<LinkKind, string> = { blocks: "is blocked by", relates: "relates to", duplicates: "is duplicated by", clones: "is cloned by" };

export function LinkedItems({ detail, readOnly }: { detail: ItemDetail; readOnly: boolean }) {
  const { item, links } = detail;
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<LinkKind>("blocks");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<{ key: string; summary: string }[]>([]);
  const [pending, start] = useTransition();
  const listId = useId();
  const headingId = `links-${item.id}`;

  useEffect(() => {
    if (!adding || q.trim().length < 2) return;
    const t = setTimeout(async () => {
      const r = await searchItems(q.trim());
      if (r.ok) setOptions(r.data.items.filter((i) => i.id !== item.id).slice(0, 8).map((i) => ({ key: i.key, summary: i.summary })));
    }, 200);
    return () => clearTimeout(t);
  }, [q, adding, item.id]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const key = q.trim().split(/\s/)[0]?.toUpperCase() ?? "";
    if (!/^[A-Z][A-Z0-9]{0,9}-\d+$/.test(key)) { setError("Enter an item key like WEB-12, or pick one from the list."); return; }
    setError(null);
    start(async () => {
      const r = await addLink(item.id, kind, key);
      if (!r.ok) { setError(r.error); return; }
      toast({ tone: "success", title: `${item.key} ${OUTWARD[kind]} ${key}` });
      setQ(""); setAdding(false);
    });
  }

  const groups = new Map<string, typeof links>();
  for (const l of links) {
    const label = l.direction === "outward" ? OUTWARD[l.kind] : INWARD[l.kind];
    groups.set(label, [...(groups.get(label) ?? []), l]);
  }

  return (
    <section className="mt-5" aria-labelledby={headingId}>
      <div className="flex items-center gap-2 px-2">
        <h2 id={headingId} className="text-sm font-semibold text-fg-muted">Linked items</h2>
        {!readOnly && !adding && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setAdding(true)}><Link2 className="size-4" aria-hidden />Link an item</Button>}
      </div>
      {adding && (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-start gap-2 px-2" aria-label="Link an item">
          <div className="w-40"><Select label="Link type" size="sm" value={kind} onValueChange={(v) => setKind(v as LinkKind)} options={(Object.keys(OUTWARD) as LinkKind[]).map((k) => ({ value: k, label: OUTWARD[k] }))} /></div>
          <div className="min-w-48 flex-1">
            <label htmlFor={`${listId}-q`} className="sr-only">Item to link</label>
            <Input id={`${listId}-q`} inputSize="sm" autoFocus list={listId} placeholder="Item key or words from its summary" value={q} maxLength={120}
              aria-invalid={!!error} aria-describedby={error ? `${listId}-err` : undefined}
              onChange={(e) => { setQ(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === "Escape") { setAdding(false); setQ(""); } }} />
            <datalist id={listId}>{q.trim().length >= 2 && options.map((o) => <option key={o.key} value={o.key}>{o.summary}</option>)}</datalist>
            {error && <p id={`${listId}-err`} className="mt-1 text-sm text-fg-danger">{error}</p>}
          </div>
          <Button size="sm" type="submit" variant="primary" disabled={pending}><Plus className="size-4" aria-hidden />{pending ? "Linking…" : "Link"}</Button>
          <IconButton label="Cancel" size="sm" icon={<X />} onClick={() => { setAdding(false); setQ(""); setError(null); }} />
        </form>
      )}
      {links.length === 0 ? (
        !adding && <p className="px-2 py-2 text-fg-subtle">Not linked to anything. Link items that block this one or repeat it.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-3 px-2">
          {[...groups.entries()].map(([label, ls]) => (
            <div key={label}>
              <h3 className="mb-1 text-sm text-fg-muted">{label}</h3>
              <ul className="overflow-hidden rounded-sm border border-border">
                {ls.map((l) => (
                  <li key={l.id} className="flex h-10 items-center gap-2 border-b border-border px-2 last:border-0 hover:bg-surface">
                    <WorkTypeIcon type={l.other.typeIcon} />
                    <Link href={`/browse/${l.other.key}`} className="shrink-0 font-mono text-xs text-fg-muted hover:underline">{l.other.key}</Link>
                    <Link href={`/browse/${l.other.key}`} className="min-w-0 flex-1 truncate hover:underline">{l.other.summary}</Link>
                    <StatusLozenge name={l.other.status} category={l.other.category} />
                    {!readOnly && <IconButton label={`Remove link to ${l.other.key}`} size="sm" icon={<X />}
                      onClick={() => start(async () => { const r = await removeLink(l.id); if (!r.ok) toast({ tone: "error", title: "Couldn't remove the link", body: r.error }); })} />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
