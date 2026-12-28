"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FolderPlus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, EmptyState } from "@/components/ui/display";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/overlays";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { checkKey, createSpace } from "@/lib/client-actions";
import { KEY_RE, suggestKey } from "@/lib/keys";
import { cn } from "@/lib/cn";

type Row = { id: string; key: string; name: string; kind: "scrum" | "kanban"; lead: string | null; itemCount: number; role: string };

export function SpacesScreen({ spaces, orgId, canCreate, openNew }: { spaces: Row[]; orgId: string; canCreate: boolean; openNew: boolean }) {
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(openNew && canCreate);
  const [sort, setSort] = useState<"name" | "key">("name");
  const shown = spaces.filter((s) => `${s.name} ${s.key}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a[sort].localeCompare(b[sort]));
  return (
    <div className="mx-auto w-full max-w-content-max px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">Projects</h1>
        {canCreate && <Button variant="primary" className="ml-auto" onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden /> Create project</Button>}
      </div>
      <div className="relative mt-4 w-full sm:w-72">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
        <Input aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} className="pl-7" />
      </div>
      <div className="mt-4">
        {spaces.length === 0 ? (
          <EmptyState icon={<FolderPlus />} title="No projects yet" body="A project is where one team’s work lives. Make one, then add your first item." action={canCreate && <Button variant="primary" onClick={() => setCreating(true)}>Create your first project</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState icon={<Search />} title={`No projects match “${q}”`} action={<Button variant="link" onClick={() => setQ("")}>Clear search</Button>} />
        ) : (
          <Table label="Projects">
            <thead><tr>
              <Th sort={sort === "name" ? "asc" : "none"} onSort={() => setSort("name")}>Name</Th>
              <Th sort={sort === "key" ? "asc" : "none"} onSort={() => setSort("key")}>Key</Th>
              <Th className="max-sm:hidden">Type</Th><Th className="max-md:hidden">Lead</Th><Th className="text-right">Items</Th>
            </tr></thead>
            <tbody>
              {shown.map((s) => (
                <Tr key={s.id}>
                  <Td><Link href={`/s/${s.key}`} className="flex items-center gap-2 font-medium text-fg-accent hover:underline">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-xs bg-info-subtle font-mono text-[9px] font-semibold text-fg-info" aria-hidden>{s.key.slice(0, 3)}</span>
                    <span className="truncate">{s.name}</span>{s.role === "viewer" && <Badge>View only</Badge>}</Link></Td>
                  <Td className="font-mono text-sm">{s.key}</Td>
                  <Td className="max-sm:hidden">{s.kind === "scrum" ? "Scrum" : "Kanban"}</Td>
                  <Td className="max-md:hidden"><span className="flex items-center gap-2"><Avatar name={s.lead} size={24} />{s.lead ?? "No lead"}</span></Td>
                  <Td className="text-right">{s.itemCount}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {creating && <CreateSpaceModal orgId={orgId} onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateSpaceModal({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [touched, setTouched] = useState(false);
  const [kind, setKind] = useState<"scrum" | "kanban">("scrum");
  const [checked, setChecked] = useState<{ key: string; tone: "ok" | "err"; text: string } | null>(null);
  const keyValid = KEY_RE.test(key);
  const keyMsg = !key ? null : !keyValid ? { tone: "err" as const, text: "Use 2–10 letters or digits, starting with a letter." } : checked?.key === key ? checked : { tone: "pending" as const, text: "Checking…" };
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  // debounced availability check
  // debounced availability check; results are keyed by the key they were checked for
  useEffect(() => {
    if (!keyValid) return;
    const t = setTimeout(async () => {
      const r = await checkKey(orgId, key);
      if (!r.ok) setChecked({ key, tone: "err", text: r.error });
      else { const d = r.data as { available: boolean; suggestion?: string }; setChecked(d.available ? { key, tone: "ok", text: `Available. Items will be ${key}-1, ${key}-2…` } : { key, tone: "err", text: `${key} is taken. Try ${d.suggestion}.` }); }
    }, 300);
    return () => clearTimeout(t);
  }, [key, keyValid, orgId]);

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Create project"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="create-space" loading={pending} disabled={!name.trim() || keyMsg?.tone !== "ok"}>Create project</Button></>}>
      <form id="create-space" className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createSpace({ orgId, key, name, kind });
          if (!r.ok) return setError(r.error);
          toast({ tone: "success", title: `${name} created` });
          router.push(`/s/${key}/${kind === "scrum" ? "backlog" : "board"}`);
        });
      }}>
        <Field label="Name" required>{(p) => <Input {...p} autoFocus value={name} maxLength={80} onChange={(e) => { setName(e.target.value); if (!touched) setKey(suggestKey(e.target.value)); }} />}</Field>
        <Field label="Key" required error={keyMsg?.tone === "err" ? keyMsg.text : undefined} help={keyMsg && keyMsg.tone !== "err" ? keyMsg.text : "Short prefix for item IDs. You can’t change it later."}>{(p) => (
          <Input {...p} value={key} maxLength={10} className="w-40 font-mono uppercase" onChange={(e) => { setTouched(true); setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); }} />
        )}</Field>
        <fieldset>
          <legend className="text-sm font-semibold text-fg-muted">Template</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(["scrum", "kanban"] as const).map((k) => (
              <label key={k} className={cn("cursor-pointer rounded-md border-2 p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus", kind === k ? "border-accent bg-accent-subtle" : "border-border hover:bg-surface")}>
                <input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />
                <span className="block font-semibold">{k === "scrum" ? "Scrum" : "Kanban"}</span>
                <span className="block text-sm text-fg-muted">{k === "scrum" ? "Backlog and sprints" : "Continuous flow on a board"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-sm bg-danger-subtle px-3 py-2 text-fg-danger">{error}</p>}
      </form>
    </Modal>
  );
}
