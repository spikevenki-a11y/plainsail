"use client";
import { RelTime } from "@/components/ui/time";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState, useTransition } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Bell, CircleHelp, Plus, Search, LogOut, UserCog, CreditCard, Users, Palette, AtSign, UserPlus, ArrowRightLeft, Rocket, MessageSquare } from "lucide-react";
import { Avatar, Badge } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { Kbd, Modal, MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/overlays";
import { ToastProvider } from "@/components/ui/toast";
import { CreateItemModal, type CreateTarget } from "./create-item-modal";
import { markNotificationsRead, registerRefresh } from "@/lib/client-actions";
import { signOut } from "@/lib/auth-actions";
import type { User } from "@/lib/data/types";

export type NotificationRow = { id: string; kind: string; text: string; readAt: string | null; createdAt: string; actor: User | null; itemKey: string | null };

export function LogoMark() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 rounded-sm font-semibold">
      <span className="flex size-7 items-center justify-center rounded-sm bg-accent text-sm text-on-accent" aria-hidden>A</span>
      <span className="max-sm:sr-only">App</span>
    </Link>
  );
}

export function AppShell({ user, orgName, notifications, targets, children }: {
  user: User; orgName: string; notifications: NotificationRow[]; targets: CreateTarget[]; children: React.ReactNode;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const router = useRouter();
  useEffect(() => registerRefresh(() => router.refresh()), [router]);

  // global shortcuts: c = create, / = search, ? = list of shortcuts (ignored while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "c") { e.preventDefault(); setCreateOpen(true); }
      if (e.key === "/") { e.preventDefault(); document.getElementById("global-search")?.focus(); }
      if (e.key === "?") { e.preventDefault(); setKeysOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <ToastProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-(--z-tooltip) focus:rounded-sm focus:bg-bg focus:p-2">Skip to content</a>
      <header className="sticky top-0 z-(--z-sidebar) flex h-topbar-height shrink-0 items-center gap-2 border-b border-border bg-bg px-3 sm:gap-3">
        <LogoMark />
        <SearchBox />
        <Button variant="primary" onClick={() => setCreateOpen(true)} aria-keyshortcuts="c" className="max-sm:w-control-height-md max-sm:px-0">
          <Plus className="size-4" aria-hidden /><span className="max-sm:sr-only">Create</span>
        </Button>
        <Notifications items={notifications} onOpenItem={(k) => router.push(`/browse/${k}`)} />
        <IconButton label="Keyboard shortcuts" icon={<CircleHelp />} className="max-sm:hidden" aria-keyshortcuts="?" onClick={() => setKeysOpen(true)} />
        <AccountMenu user={user} orgName={orgName} />
      </header>
      <CreateItemModal open={createOpen} onOpenChange={setCreateOpen} targets={targets} />
      <ShortcutsDialog open={keysOpen} onOpenChange={setKeysOpen} />
      {children}
    </ToastProvider>
  );
}

function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <form
      role="search"
      className="relative mx-auto w-full max-w-[560px] min-w-0"
      onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("q"); router.push(`/search?q=${encodeURIComponent(String(q ?? ""))}`); }}
    >
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
      <input
        id="global-search" name="q" type="search" aria-label="Search work items" placeholder="Search" aria-keyshortcuts="/"
        defaultValue={params.get("q") ?? ""}
        className="h-control-height-md w-full rounded-sm border border-border-input bg-bg pl-8 pr-9 text-base placeholder:text-fg-subtle hover:bg-surface"
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 max-sm:hidden" aria-hidden><Kbd>/</Kbd></span>
    </form>
  );
}

const kindIcon = { mention: AtSign, assigned: UserPlus, status: ArrowRightLeft, sprint: Rocket, comment: MessageSquare } as const;

function Notifications({ items, onOpenItem }: { items: NotificationRow[]; onOpenItem: (key: string) => void }) {
  const unread = items.filter((n) => !n.readAt).length;
  const [, start] = useTransition();
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <span className="relative">
        <Popover.Trigger asChild>
          <IconButton label={unread ? `Notifications, ${unread} unread` : "Notifications"} icon={<Bell />} />
        </Popover.Trigger>
        {unread > 0 && <span aria-hidden className="pointer-events-none absolute -right-1 -top-1"><Badge tone="danger">{unread}</Badge></span>}
      </span>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="z-(--z-dropdown) w-[min(380px,calc(100vw-16px))] rounded-md bg-surface-overlay shadow-pop" aria-label="Notifications">
          <div className="flex h-11 items-center justify-between border-b border-border px-4">
            <h2 className="font-semibold">Notifications</h2>
            <Button variant="link" size="sm" disabled={!unread} onClick={() => start(async () => { await markNotificationsRead(); })}>Mark all as read</Button>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-fg-muted">You’re all caught up. Mentions and assignments show up here.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto py-1">
              {items.map((n) => {
                const Icon = kindIcon[n.kind as keyof typeof kindIcon] ?? Bell;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      disabled={!n.itemKey}
                      onClick={() => { start(async () => { await markNotificationsRead([n.id]); }); if (n.itemKey) { setOpen(false); onOpenItem(n.itemKey); } }}
                      className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-surface-hover disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <Avatar name={n.actor?.displayName} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block"><strong className="font-semibold">{n.actor?.displayName ?? "We"}</strong> {n.text}</span>
                        <span className="mt-0.5 flex items-center gap-1 text-sm text-fg-muted"><Icon className="size-3.5" aria-hidden /><RelTime iso={n.createdAt} /></span>
                      </span>
                      {!n.readAt && <span role="img" className="mt-2 size-2 shrink-0 rounded-pill bg-accent" aria-label="Unread" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function AccountMenu({ user, orgName }: { user: User; orgName: string }) {
  const router = useRouter();
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button type="button" aria-label={`Account: ${user.displayName}`} className="shrink-0 rounded-pill">
          <Avatar name={user.displayName} size={32} />
        </button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>{user.displayName} · {orgName}</MenuLabel>
        <MenuItem icon={<UserCog />} onSelect={() => router.push("/account")}>Account settings</MenuItem>
        <MenuItem icon={<Users />} onSelect={() => router.push("/admin/people")}>People</MenuItem>
        <MenuItem icon={<CreditCard />} onSelect={() => router.push("/admin/billing")}>Plan and billing</MenuItem>
        <MenuItem icon={<Palette />} onSelect={() => router.push("/design")}>Design system</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<LogOut />} onSelect={() => signOut()}>Sign out</MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}

const SHORTCUTS: [string, [string, string][]][] = [
  ["Anywhere", [["c", "Create a work item"], ["/", "Search"], ["?", "This list"]]],
  ["With an item open", [["s", "Change status"], ["a", "Change assignee"], ["i", "Assign to me"], ["p", "Change priority"], ["m", "Move to a sprint"], ["Esc", "Close the item"]]],
  ["Board and backlog", [["Space", "Pick up a card or row, then arrows to move it, Space to drop"], ["Enter", "Open the focused item"]]],
  ["Editing text", [["Ctrl Enter", "Save"], ["Esc", "Cancel"], ["## ", "Heading (in descriptions)"], ["- ", "Bulleted list"]]],
];
function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Keyboard shortcuts" size="md">
      <div className="grid gap-5 sm:grid-cols-2">
        {SHORTCUTS.map(([group, keys]) => (
          <section key={group} aria-label={group}>
            <h3 className="mb-2 text-sm font-semibold text-fg-muted">{group}</h3>
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5">
              {keys.map(([k, what]) => (<Fragment key={k + what}><dt><Kbd>{k}</Kbd></dt><dd className="text-sm">{what}</dd></Fragment>))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
