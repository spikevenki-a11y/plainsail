"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Click-to-edit text. Saves on blur or Enter, Esc cancels (matches the recon: autosave, no Save button).
 * States: view, editing, saving, error. `onSave` should throw to signal an error.
 */
export function InlineEdit({
  value, onSave, label, placeholder = "Add a value", multiline, className, readOnly, textClass = "text-base",
}: {
  value: string;
  onSave: (v: string) => Promise<void> | void;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  readOnly?: boolean;
  textClass?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [err, setErr] = useState<string>();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => { if (editing) ref.current?.select(); }, [editing]);

  async function commit() {
    if (draft === value) return setEditing(false);
    setState("saving");
    try {
      await onSave(draft.trim());
      setState("idle");
      setEditing(false);
    } catch (e) {
      setState("error");
      setErr(e instanceof Error ? e.message : "Couldn't save. Try again.");
    }
  }

  if (!editing)
    return (
      <button
        type="button"
        disabled={readOnly}
        onClick={() => { setDraft(value); setEditing(true); }}
        aria-label={`${label}: ${value || placeholder}`}
        aria-description={readOnly ? undefined : "Click to edit"}
        className={cn(
          "block w-full rounded-sm px-2 py-1 text-left transition-colors transition-fast",
          readOnly ? "cursor-default" : "hover:bg-surface-hover",
          !value && "text-fg-subtle",
          textClass, className,
        )}
      >
        {value || placeholder}
      </button>
    );

  const Comp = multiline ? "textarea" : "input";
  return (
    <div className={cn("relative", className)}>
      <Comp
        ref={ref}
        aria-label={label}
        aria-invalid={state === "error" || undefined}
        value={draft}
        disabled={state === "saving"}
        onChange={(e) => { setDraft(e.target.value); if (state === "error") setState("idle"); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); setDraft(value); setState("idle"); setEditing(false); }
          if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) { e.preventDefault(); commit(); }
        }}
        className={cn(
          "w-full rounded-sm border-2 border-focus bg-bg px-[6px] py-[2px] outline-none",
          state === "error" && "border-danger",
          multiline && "min-h-24 resize-y",
          textClass,
        )}
      />
      {state === "saving" && <Loader2 className="absolute right-2 top-2 size-4 animate-spin text-fg-muted" aria-label="Saving" />}
      {state === "error" && <p role="alert" className="mt-1 text-sm text-fg-danger">{err}</p>}
    </div>
  );
}
