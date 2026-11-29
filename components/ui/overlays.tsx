"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Sel from "@radix-ui/react-select";
import * as Tip from "@radix-ui/react-tooltip";
import * as Tabs from "@radix-ui/react-tabs";
import * as Check from "@radix-ui/react-checkbox";
import { Check as CheckIcon, ChevronDown, X, Maximize2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./button";

/* ---------------- Modal ---------------- */
export function Modal({
  open, onOpenChange, title, description, size = "md", children, footer, trigger,
}: {
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
  footer?: React.ReactNode;
  trigger?: React.ReactNode;
}) {
  const w = size === "sm" ? "max-w-[400px]" : size === "lg" ? "max-w-[800px]" : "max-w-[600px]";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-modal) bg-[rgb(23_25_28/0.5)]" />
        <Dialog.Content
          className={cn(
            "fixed left-1/2 top-[12vh] z-(--z-modal) flex max-h-[76vh] w-[calc(100vw-32px)] -translate-x-1/2 flex-col rounded-md bg-surface-overlay shadow-modal",
            w,
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
            <div>
              <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-base text-fg-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close" icon={<X />} size="sm" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-border px-6 py-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ---------------- Side panel (work item view) ---------------- */
export function SidePanel({
  open, onOpenChange, title, children, onExpand, inline,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  children: React.ReactNode;
  onExpand?: () => void;
  /** render in-flow (for the /design page) instead of as a fixed overlay */
  inline?: boolean;
}) {
  const body = (
    <>
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <Dialog.Title className="truncate text-sm font-semibold text-fg-muted">{title}</Dialog.Title>
        <div className="flex gap-1">
          {onExpand && <IconButton label="Open full page" icon={<Maximize2 />} size="sm" onClick={onExpand} />}
          <Dialog.Close asChild><IconButton label="Close panel" icon={<X />} size="sm" /></Dialog.Close>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </>
  );
  if (inline)
    return (
      <Dialog.Root open modal={false}>
        <div className="flex h-[420px] w-full max-w-panel-width flex-col rounded-md border border-border bg-surface-overlay shadow-pop">{body}</div>
      </Dialog.Root>
    );
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Portal>
        {/* non-modal: the board stays interactive behind the panel, Esc closes it */}
        <Dialog.Content
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed bottom-0 right-0 top-topbar-height z-(--z-panel) flex w-full max-w-panel-width flex-col border-l border-border bg-surface-overlay shadow-pop md:min-w-panel-min"
        >
          {body}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ---------------- Dropdown menu ---------------- */
export const MenuRoot = Menu.Root;
export const MenuTrigger = Menu.Trigger;
export function MenuContent({ children, align = "start" }: { children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <Menu.Portal>
      <Menu.Content align={align} sideOffset={4} className="z-(--z-dropdown) min-w-44 rounded-md bg-surface-overlay py-1 shadow-pop">
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}
export function MenuItem({ children, danger, icon, shortcut, ...rest }: Menu.DropdownMenuItemProps & { danger?: boolean; icon?: React.ReactNode; shortcut?: string }) {
  return (
    <Menu.Item
      className={cn(
        "flex h-8 cursor-default items-center gap-2 px-3 text-base outline-none data-[highlighted]:bg-surface-hover data-[disabled]:text-fg-disabled",
        danger ? "text-fg-danger" : "text-fg",
      )}
      {...rest}
    >
      {icon && <span aria-hidden className="[&>svg]:size-4 text-fg-muted">{icon}</span>}
      <span className="flex-1">{children}</span>
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </Menu.Item>
  );
}
export const MenuSeparator = () => <Menu.Separator className="my-1 h-px bg-border" />;
export const MenuLabel = ({ children }: { children: React.ReactNode }) => (
  <Menu.Label className="px-3 pb-1 pt-2 text-xs uppercase tracking-wide text-fg-subtle">{children}</Menu.Label>
);

/* ---------------- Select ---------------- */
export function Select({
  value, onValueChange, options, placeholder = "Select…", label, disabled, size = "md", id, open, onOpenChange, keyshortcuts,
}: {
  /** Controlled open state, for opening from a keyboard shortcut. */
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  keyshortcuts?: string;
  value?: string;
  onValueChange?: (v: string) => void;
  options: { value: string; label: string; icon?: React.ReactNode }[];
  placeholder?: string;
  label: string;
  disabled?: boolean;
  size?: "sm" | "md";
  id?: string;
}) {
  return (
    <Sel.Root value={value} onValueChange={onValueChange} disabled={disabled} open={open} onOpenChange={onOpenChange}>
      <Sel.Trigger
        id={id}
        aria-label={label}
        aria-keyshortcuts={keyshortcuts}
        className={cn(
          "inline-flex w-full items-center justify-between gap-2 rounded-sm border border-border-input bg-bg px-2 text-left text-fg",
          "hover:bg-surface data-[placeholder]:text-fg-subtle disabled:cursor-not-allowed disabled:border-border disabled:bg-surface disabled:text-fg-disabled",
          size === "sm" ? "h-control-height-sm text-sm" : "h-control-height-md text-base",
        )}
      >
        <Sel.Value placeholder={placeholder} />
        <Sel.Icon><ChevronDown className="size-4 text-fg-muted" aria-hidden /></Sel.Icon>
      </Sel.Trigger>
      <Sel.Portal>
        <Sel.Content position="popper" sideOffset={4} className="z-(--z-dropdown) max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md bg-surface-overlay py-1 shadow-pop">
          <Sel.Viewport>
            {options.map((o) => (
              <Sel.Item key={o.value} value={o.value} className="flex h-8 cursor-default items-center gap-2 px-3 text-base outline-none data-[highlighted]:bg-surface-hover data-[state=checked]:font-semibold">
                {o.icon && <span aria-hidden>{o.icon}</span>}
                <Sel.ItemText>{o.label}</Sel.ItemText>
                <Sel.ItemIndicator className="ml-auto"><CheckIcon className="size-4 text-fg-accent" aria-hidden /></Sel.ItemIndicator>
              </Sel.Item>
            ))}
          </Sel.Viewport>
        </Sel.Content>
      </Sel.Portal>
    </Sel.Root>
  );
}

/* ---------------- Tooltip ---------------- */
export function Tooltip({ content, children, side = "top" }: { content: string; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tip.Provider delayDuration={400}>
      <Tip.Root>
        <Tip.Trigger asChild>{children}</Tip.Trigger>
        <Tip.Portal>
          <Tip.Content side={side} sideOffset={6} className="z-(--z-tooltip) rounded-sm bg-fg px-2 py-1 text-sm text-bg shadow-pop">
            {content}
          </Tip.Content>
        </Tip.Portal>
      </Tip.Root>
    </Tip.Provider>
  );
}

/* ---------------- Tabs ---------------- */
export function TabsBar({ tabs, value, onValueChange, label, panels }: { tabs: { value: string; label: string; count?: number }[]; value: string; onValueChange: (v: string) => void; label: string; panels?: Record<string, React.ReactNode> }) {
  return (
    <Tabs.Root value={value} onValueChange={onValueChange}>
      <Tabs.List aria-label={label} className="flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <Tabs.Trigger
            key={t.value}
            value={t.value}
            className="relative -mb-px h-9 rounded-t-sm px-3 text-base font-medium text-fg-muted hover:text-fg data-[state=active]:text-fg-accent data-[state=active]:shadow-[inset_0_-2px_0_var(--c-accent)]"
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 rounded-pill bg-surface-sunken px-1.5 text-xs text-fg-muted">{t.count}</span>}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {panels && tabs.map((t) => <Tabs.Content key={t.value} value={t.value} forceMount hidden={t.value !== value} className="focus-visible:outline-offset-4">{t.value === value ? panels[t.value] : null}</Tabs.Content>)}
    </Tabs.Root>
  );
}

/* ---------------- Checkbox ---------------- */
export function Checkbox({ label, checked, onCheckedChange, disabled, hideLabel }: { label: string; checked: boolean | "indeterminate"; onCheckedChange?: (c: boolean) => void; disabled?: boolean; hideLabel?: boolean }) {
  return (
    <label className={cn("inline-flex items-center gap-2 text-base", disabled ? "text-fg-disabled" : "text-fg")}>
      <Check.Root
        checked={checked}
        onCheckedChange={(c) => onCheckedChange?.(c === true)}
        disabled={disabled}
        aria-label={hideLabel ? label : undefined}
        className="flex size-4 shrink-0 items-center justify-center rounded-xs border-2 border-border-input bg-bg data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent disabled:border-border disabled:bg-surface"
      >
        <Check.Indicator className="text-on-accent">
          {checked === "indeterminate" ? <span className="block h-0.5 w-2 bg-on-accent" /> : <CheckIcon className="size-3" strokeWidth={3} />}
        </Check.Indicator>
      </Check.Root>
      {!hideLabel && label}
    </label>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-xs border border-border-strong bg-surface px-1 font-mono text-xs text-fg-muted">{children}</kbd>;
}
