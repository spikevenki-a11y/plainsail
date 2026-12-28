"use client";
import { useState } from "react";
import { Plus, Trash2, Copy, Link2, Pencil, Inbox, SearchX, ChevronDown, Lock } from "lucide-react";
import tokens from "@/styles/tokens.json";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal, SidePanel, MenuRoot, MenuTrigger, MenuContent, MenuItem, MenuSeparator, MenuLabel, Select, Tooltip, TabsBar, Checkbox, Kbd } from "@/components/ui/overlays";
import { Avatar, AvatarGroup, Badge, EmptyState, PriorityIcon, Skeleton, Spinner, StatusLozenge, WorkTypeIcon, priorityLabel } from "@/components/ui/display";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Table, Th, Td, Tr } from "@/components/ui/table";
import { BoardCard, BoardColumn, BacklogRow, SprintContainer, type ItemLite } from "@/components/work/pieces";
import { Topbar, Sidebar } from "@/components/shell/shell";

const items: ItemLite[] = [
  { key: "WEB-12", summary: "Let guests reset their password from the sign-in page", type: "story", priority: 2, points: 5, assignee: "Priya Raman", status: { name: "To Do", category: "todo" }, epic: "Accounts" },
  { key: "WEB-14", summary: "Checkout button overlaps the footer on small screens", type: "bug", priority: 1, points: 2, assignee: "Sam Okafor", status: { name: "In Progress", category: "in_progress" }, flagged: true },
  { key: "WEB-9", summary: "Write release notes", type: "task", priority: 4, assignee: undefined, status: { name: "Done", category: "done" }, labels: ["docs"] },
  { key: "WEB-3", summary: "Billing overhaul", type: "epic", priority: 3, points: 13, assignee: "Lena Fischer", status: { name: "In Progress", category: "in_progress" } },
  { key: "WEB-15", summary: "Add retry to webhook handler", type: "subtask", priority: 5, points: 1, assignee: "Sam Okafor", status: { name: "To Do", category: "todo" } },
];

function Section({ id, title, children, note }: { id: string; title: string; children: React.ReactNode; note?: string }) {
  return (
    <section id={id} className="border-t border-border py-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="mt-1 text-fg-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
const Row = ({ children, label }: { children: React.ReactNode; label?: string }) => (
  <div className="mb-3 flex flex-wrap items-center gap-3">
    {label && <span className="w-28 shrink-0 text-sm text-fg-muted">{label}</span>}
    {children}
  </div>
);

function Demo() {
  const toast = useToast();
  const [modal, setModal] = useState(false);
  const [tab, setTab] = useState("comments");
  const [sel, setSel] = useState("2");
  const [chk, setChk] = useState(true);
  const [summary, setSummary] = useState("Let guests reset their password from the sign-in page");
  const [sprintOpen, setSprintOpen] = useState(true);

  const colors = Object.entries(tokens.color);
  const type = Object.entries(tokens.type) as [string, { size: number; line: number; weight: number; _use: string }][];

  return (
    <div className="mx-auto max-w-content-max px-6 pb-24">
      <header className="py-8">
        <p className="text-xs uppercase tracking-wide text-fg-subtle">Design system · placeholder brand</p>
        <h1 className="mt-1 text-xl font-semibold">Primitives</h1>
        <p className="mt-2 max-w-[640px] text-fg-muted">
          Every component, in every state, built in isolation before any screen. All values come from <code className="font-mono text-sm">tokens.json</code>; the teal accent and “A” mark are placeholders for /replica-brand.
        </p>
      </header>

      <Section id="color" title="Colour roles" note={`${colors.length} roles · 0 AA contrast failures (contrast.py)`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {colors.map(([k, v]) => (
            <div key={k} className="overflow-hidden rounded-sm border border-border">
              <div className="h-10" style={{ background: v as string }} />
              <div className="px-2 py-1.5"><p className="truncate text-sm font-semibold">{k}</p><p className="font-mono text-xs text-fg-muted">{v as string}</p></div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="type" title="Type scale" note="Inter (OFL), 4px grid. Dense 14px base for a work app.">
        {type.map(([k, t]) => (
          <div key={k} className="flex items-baseline gap-4 border-b border-border py-2 last:border-0">
            <span className="w-32 shrink-0 font-mono text-xs text-fg-muted">{k} · {t.size}/{t.line} · {t.weight}</span>
            <span style={{ fontSize: t.size, lineHeight: `${t.line}px`, fontWeight: t.weight }}>Plan the sprint and ship it</span>
            <span className="ml-auto hidden text-sm text-fg-subtle md:block">{t._use}</span>
          </div>
        ))}
      </Section>

      <Section id="buttons" title="Buttons">
        {(["primary", "secondary", "ghost", "danger", "link"] as const).map((v) => (
          <Row key={v} label={v}>
            <Button variant={v}>Start sprint</Button>
            <Button variant={v}><Plus className="size-4" aria-hidden /> With icon</Button>
            <Button variant={v} disabled>Disabled</Button>
            {v !== "link" && <Button variant={v} loading>Saving</Button>}
          </Row>
        ))}
        <Row label="sizes">
          <Button size="sm">Small 28</Button><Button size="md">Medium 32</Button><Button size="lg">Large 40</Button>
        </Row>
        <Row label="icon / toggle">
          <IconButton label="Edit" icon={<Pencil />} /><IconButton label="Copy link" icon={<Link2 />} variant="secondary" />
          <IconButton label="Delete" icon={<Trash2 />} size="sm" />
          <Button variant="ghost" selected>Only my items</Button><Button variant="ghost">Recently updated</Button>
        </Row>
      </Section>

      <Section id="fields" title="Inputs and fields">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Summary" required help="Keep it short. You can add detail in the description.">{(p) => <Input {...p} placeholder="What needs doing?" />}</Field>
          <Field label="Project key" required error="That key is taken. Try WEB2.">{(p) => <Input {...p} defaultValue="WEB" />}</Field>
          <Field label="Reporter">{(p) => <Input {...p} defaultValue="Priya Raman" disabled />}</Field>
          <Field label="Sprint goal">{(p) => <Textarea {...p} placeholder="What does this sprint deliver?" />}</Field>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-fg-muted" id="prio-l">Priority</span>
            <Select label="Priority" value={sel} onValueChange={setSel} options={[1, 2, 3, 4, 5].map((p) => ({ value: String(p), label: priorityLabel(p)!, icon: <PriorityIcon priority={p as 1} /> }))} />
          </div>
          <div className="flex flex-col gap-3 pt-6">
            <Checkbox label="Create another" checked={chk} onCheckedChange={setChk} />
            <Checkbox label="Some selected" checked="indeterminate" />
            <Checkbox label="Disabled" checked={false} disabled />
          </div>
        </div>
      </Section>

      <Section id="menus" title="Menus, tooltip, tabs, keys">
        <Row>
          <MenuRoot>
            <MenuTrigger asChild><Button>Actions <ChevronDown className="size-4" aria-hidden /></Button></MenuTrigger>
            <MenuContent>
              <MenuLabel>Item</MenuLabel>
              <MenuItem icon={<Copy />} shortcut="⌘D">Clone</MenuItem>
              <MenuItem icon={<Link2 />}>Copy link</MenuItem>
              <MenuItem disabled icon={<Lock />}>Move (no permission)</MenuItem>
              <MenuSeparator />
              <MenuItem danger icon={<Trash2 />}>Delete</MenuItem>
            </MenuContent>
          </MenuRoot>
          <Tooltip content="Assign to me (i)"><Button variant="ghost">Hover or focus me</Button></Tooltip>
          <span className="flex items-center gap-1 text-fg-muted">Create <Kbd>c</Kbd> Search <Kbd>/</Kbd> Commands <Kbd>⌘K</Kbd></span>
        </Row>
        <TabsBar label="Activity" value={tab} onValueChange={setTab} tabs={[{ value: "comments", label: "Comments", count: 4 }, { value: "history", label: "History" }, { value: "worklog", label: "Work log" }]} />
      </Section>

      <Section id="display" title="Status, type, priority, people">
        <Row label="status">
          <StatusLozenge name="To Do" category="todo" /><StatusLozenge name="In Review" category="in_progress" /><StatusLozenge name="Done" category="done" />
        </Row>
        <Row label="work types">
          {(["epic", "story", "task", "bug", "subtask"] as const).map((t) => <span key={t} className="flex items-center gap-1.5"><WorkTypeIcon type={t} /><span className="text-sm capitalize">{t}</span></span>)}
        </Row>
        <Row label="priority">
          {([1, 2, 3, 4, 5] as const).map((p) => <span key={p} className="flex items-center gap-1.5"><PriorityIcon priority={p} /><span className="text-sm">{priorityLabel(p)}</span></span>)}
        </Row>
        <Row label="avatars">
          <Avatar name="Priya Raman" size={20} /><Avatar name="Sam Okafor" size={24} /><Avatar name="Lena Fischer" size={32} /><Avatar name="Kenji Mori" size={40} /><Avatar name={null} size={32} />
          <AvatarGroup people={["Priya Raman", "Sam Okafor", "Lena Fischer", "Kenji Mori", "Ana Silva", "Omar Haddad"].map((name) => ({ name }))} />
        </Row>
        <Row label="badges">
          <Badge>8</Badge><Badge tone="accent">New</Badge><Badge tone="danger">3</Badge><Badge tone="success">Released</Badge><Badge tone="warning">Due soon</Badge>
        </Row>
      </Section>

      <Section id="board" title="Board: columns and cards" note="States: default, selected, dragging, drag ghost, flagged, done; column empty, over WIP limit, drop not allowed, drop target.">
        <div className="flex gap-3 overflow-x-auto pb-2">
          <BoardColumn name="To Do" count={2} onAdd={() => {}}>
            <BoardCard item={items[0]} state="selected" />
            <BoardCard item={items[4]} state="ghost" />
          </BoardColumn>
          <BoardColumn name="In Progress" count={3} wipMax={2} dropActive>
            <BoardCard item={items[1]} />
            <BoardCard item={items[3]} state="dragging" />
            <BoardCard item={{ ...items[0], key: "WEB-20", summary: "Rate-limit invite emails", type: "task", assignee: "Kenji Mori", epic: undefined, points: 3 }} />
          </BoardColumn>
          <BoardColumn name="In Review" count={0} dropDisabled />
          <BoardColumn name="Done" count={1}><BoardCard item={items[2]} /></BoardColumn>
          <BoardColumn name="Blocked" count={0} />
        </div>
      </Section>

      <Section id="backlog" title="Backlog: sprint container and rows">
        <div className="flex flex-col gap-4">
          <SprintContainer title="WEB Sprint 4" meta="2 Dec – 16 Dec · Ship self-serve password reset" state="active" count={3} points={{ todo: 6, progress: 13, done: 0 }} capacity={16} open={sprintOpen} onToggle={() => setSprintOpen(!sprintOpen)} action={<Button size="sm">Complete sprint</Button>}>
            <BacklogRow item={items[0]} selected />
            <BacklogRow item={items[1]} />
            <BacklogRow item={items[3]} dragging />
          </SprintContainer>
          <SprintContainer title="WEB Sprint 5" state="future" count={0} points={{ todo: 0, progress: 0, done: 0 }} action={<Button size="sm" variant="primary">Start sprint</Button>} />
          <SprintContainer title="Backlog" state="backlog" count={1} points={{ todo: 0, progress: 0, done: 0 }} action={<Button size="sm">Create sprint</Button>}>
            <BacklogRow item={items[2]} />
          </SprintContainer>
        </div>
      </Section>

      <Section id="panel" title="Work item panel, inline edit, modal, toast">
        <div className="grid gap-6 lg:grid-cols-2">
          <SidePanel inline open onOpenChange={() => {}} title="WEB-12" onExpand={() => {}}>
            <InlineEdit label="Summary" value={summary} onSave={(v) => setSummary(v)} textClass="text-lg font-semibold" />
            <div className="mt-3 flex gap-2"><Button size="sm"><Plus className="size-4" aria-hidden /> Child item</Button><Button size="sm"><Link2 className="size-4" aria-hidden /> Link</Button></div>
            <h4 className="mt-4 px-2 text-sm font-semibold text-fg-muted">Description</h4>
            <InlineEdit label="Description" value="" multiline placeholder="Add a description…" onSave={() => {}} />
            <h4 className="mt-4 px-2 text-sm font-semibold text-fg-muted">Save fails</h4>
            <InlineEdit label="Points" value="5" onSave={async () => { await new Promise((r) => setTimeout(r, 400)); throw new Error("Points must be a number from 0 to 100."); }} />
            <dl className="mt-4 grid grid-cols-[120px_1fr] items-center gap-y-2 px-2 text-base">
              <dt className="text-fg-muted">Status</dt><dd><StatusLozenge name="To Do" category="todo" /></dd>
              <dt className="text-fg-muted">Assignee</dt><dd className="flex items-center gap-2"><Avatar name="Priya Raman" /> Priya Raman</dd>
              <dt className="text-fg-muted">Loading</dt><dd><Skeleton className="h-4 w-40" /></dd>
            </dl>
          </SidePanel>
          <div className="flex flex-col gap-4">
            <Row>
              <Button variant="primary" onClick={() => setModal(true)}>Open “Complete sprint”</Button>
              <Button onClick={() => toast({ tone: "success", title: "WEB-21 created", action: { label: "View item", onClick: () => {} } })}>Success toast</Button>
              <Button onClick={() => toast({ tone: "error", title: "Couldn't move WEB-14", body: "This move isn't allowed by the workflow." })}>Error toast</Button>
              <Spinner />
            </Row>
            <div className="rounded-md border border-border"><EmptyState icon={<Inbox />} title="Nothing in this sprint yet" body="Drag items in from the backlog, or create one here." action={<Button variant="primary"><Plus className="size-4" aria-hidden /> Create item</Button>} /></div>
            <div className="rounded-md border border-border"><EmptyState icon={<SearchX />} title="No matching items" body="Try removing a filter or searching a different word." action={<Button variant="link">Clear filters</Button>} /></div>
          </div>
        </div>
        <Modal
          open={modal}
          onOpenChange={setModal}
          title="Complete WEB Sprint 4"
          description="This sprint has 1 completed and 2 open items."
          footer={<><Button variant="ghost" onClick={() => setModal(false)}>Cancel</Button><Button variant="primary" onClick={() => { setModal(false); toast({ tone: "success", title: "Sprint completed", body: "2 open items moved to WEB Sprint 5." }); }}>Complete sprint</Button></>}
        >
          <Field label="Move open items to">{(p) => <Select id={p.id} label="Move open items to" value="next" options={[{ value: "next", label: "WEB Sprint 5" }, { value: "new", label: "New sprint" }, { value: "backlog", label: "Backlog" }]} />}</Field>
        </Modal>
      </Section>

      <Section id="table" title="Table (list view, search results)">
        <Table label="Work items">
          <thead><tr><Th>Type</Th><Th sort="asc" onSort={() => {}}>Key</Th><Th sort="none" onSort={() => {}}>Summary</Th><Th>Status</Th><Th>Assignee</Th><Th className="text-right">Points</Th></tr></thead>
          <tbody>
            {items.map((it, i) => (
              <Tr key={it.key} selected={i === 1}>
                <Td><WorkTypeIcon type={it.type} /></Td>
                <Td className="font-mono text-xs text-fg-muted">{it.key}</Td>
                <Td>{it.summary}</Td>
                <Td><StatusLozenge name={it.status.name} category={it.status.category} /></Td>
                <Td><span className="flex items-center gap-2"><Avatar name={it.assignee} /> {it.assignee ?? <span className="text-fg-subtle">Unassigned</span>}</span></Td>
                <Td className="text-right">{it.points ?? "–"}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Section>

      <Section id="shell" title="App shell" note="Top bar 56px, sidebar 240px (56px collapsed).">
        <div className="overflow-hidden rounded-md border border-border">
          <Topbar unread={3} />
          <div className="flex h-[440px]">
            <Sidebar active="Board" />
            <Sidebar active="Backlog" collapsed />
            <div className="flex-1 bg-bg p-6 text-fg-muted">Content area</div>
          </div>
        </div>
      </Section>
    </div>
  );
}

export default function DesignPage() {
  return <ToastProvider><Demo /></ToastProvider>;
}
