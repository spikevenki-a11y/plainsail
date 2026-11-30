"use client";
import { useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { Bold, Italic, Strikethrough, Code, Heading2, List, ListOrdered, Quote, SquareCode, Link2, Undo2, FileCode2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { wordsLost, type RichNode } from "@/lib/rich-text";

/* ---------------- read-only renderer: JSON → React elements (no innerHTML) ---------------- */
export { RichTextView } from "./rich-text-view";

/* ---------------- editor ---------------- */
type Tool = { label: string; shortcut: string; icon: React.ReactNode; active: (e: Editor) => boolean; run: (e: Editor) => void };
const tools: Tool[] = [
  { label: "Bold", shortcut: "Ctrl+B", icon: <Bold />, active: (e) => e.isActive("bold"), run: (e) => e.chain().focus().toggleBold().run() },
  { label: "Italic", shortcut: "Ctrl+I", icon: <Italic />, active: (e) => e.isActive("italic"), run: (e) => e.chain().focus().toggleItalic().run() },
  { label: "Strikethrough", shortcut: "Ctrl+Shift+S", icon: <Strikethrough />, active: (e) => e.isActive("strike"), run: (e) => e.chain().focus().toggleStrike().run() },
  { label: "Inline code", shortcut: "Ctrl+E", icon: <Code />, active: (e) => e.isActive("code"), run: (e) => e.chain().focus().toggleCode().run() },
  { label: "Heading", shortcut: "## space", icon: <Heading2 />, active: (e) => e.isActive("heading"), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { label: "Bulleted list", shortcut: "- space", icon: <List />, active: (e) => e.isActive("bulletList"), run: (e) => e.chain().focus().toggleBulletList().run() },
  { label: "Numbered list", shortcut: "1. space", icon: <ListOrdered />, active: (e) => e.isActive("orderedList"), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { label: "Quote", shortcut: "> space", icon: <Quote />, active: (e) => e.isActive("blockquote"), run: (e) => e.chain().focus().toggleBlockquote().run() },
  { label: "Code block", shortcut: "``` space", icon: <SquareCode />, active: (e) => e.isActive("codeBlock"), run: (e) => e.chain().focus().toggleCodeBlock().run() },
];

const MODE_KEY = "editor-mode";

/** Edit a document. Markdown shortcuts work as you type. Ctrl/Cmd+Enter saves, Esc cancels. */
export function RichTextEditor({ initial, label, placeholder, onSave, onCancel, saving, error }: {
  initial: RichNode; label: string; placeholder?: string; saving?: boolean; error?: string;
  onSave: (doc: RichNode) => void; onCancel: () => void;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: "end",
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"], HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } } }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      Markdown,
    ],
    content: initial,
    editorProps: {
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label, class: "rich-text min-h-32 px-3 py-2 outline-none" },
      handleKeyDown: (_view, e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); return true; }
        if (e.key === "Escape") { e.preventDefault(); onCancel(); return true; }
        return false;
      },
    },
  });
  const state = useEditorState({ editor, selector: (s) => (s.editor ? tools.map((t) => t.active(s.editor!)) : []) });
  // markdown source mode: the same document, edited as text. The choice is remembered in this browser.
  const [mode, setMode] = useState<"rich" | "markdown">(() => { try { return localStorage.getItem(MODE_KEY) === "markdown" ? "markdown" : "rich"; } catch { return "rich"; } });
  const [source, setSource] = useState<string | null>(null);
  const shownSource = mode === "markdown" ? source ?? editor?.getMarkdown() ?? "" : "";
  // BUG-017: markdown the document can't hold (tables, raw HTML…) is named before anything is dropped
  const [loss, setLoss] = useState<{ words: string[]; then: "save" | "rich" } | null>(null);
  function lostWords() {
    if (!editor?.markdown) return [];
    return wordsLost(shownSource, editor.markdown.parse(shownSource) as RichNode);
  }
  function switchMode(next: "rich" | "markdown", force = false) {
    if (!editor || next === mode) return;
    if (next === "markdown") setSource(editor.getMarkdown());
    else {
      const lost = force ? [] : lostWords();
      if (lost.length) { setLoss({ words: lost, then: "rich" }); return; }
      editor.commands.setContent(shownSource, { contentType: "markdown" }); setSource(null);
    }
    setLoss(null);
    setMode(next);
    try { localStorage.setItem(MODE_KEY, next); } catch { /* private mode: fine */ }
  }
  function submit(force = false) {
    if (!editor) return;
    if (mode === "markdown") {
      const lost = force ? [] : lostWords();
      if (lost.length) { setLoss({ words: lost, then: "save" }); return; }
      editor.commands.setContent(shownSource, { contentType: "markdown" });
    }
    setLoss(null);
    onSave(JSON.parse(JSON.stringify(editor.getJSON())) as RichNode) /* plain objects only: server actions can't send Tiptap's attrs objects */;
  }
  function applyLink() {
    if (!editor) return;
    const v = href.trim();
    if (!v) editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: /^(https?:\/\/|mailto:)/i.test(v) ? v : `https://${v}` }).run();
    setLinkOpen(false); setHref("");
  }
  return (
    <div className={cn("rounded-sm border-2 bg-bg", error ? "border-danger" : "border-focus")}>
      <div role="toolbar" aria-label={`${label} formatting`} className="flex flex-wrap items-center gap-0.5 border-b border-border p-1">
        {tools.map((t, i) => (
          <button key={t.label} type="button" aria-pressed={!!state?.[i]} aria-label={t.label} title={`${t.label} (${t.shortcut})`} disabled={!editor || mode === "markdown"}
            onMouseDown={(e) => e.preventDefault()} onClick={() => editor && t.run(editor)}
            className={cn("inline-flex size-7 items-center justify-center rounded-xs text-fg-muted hover:bg-surface-hover hover:text-fg [&>svg]:size-4", state?.[i] && "bg-accent-subtle text-fg-accent")}>
            {t.icon}
          </button>
        ))}
        <button type="button" aria-label="Link" aria-pressed={!!editor?.isActive("link")} aria-expanded={linkOpen} title="Link" disabled={!editor || mode === "markdown"}
          onMouseDown={(e) => e.preventDefault()} onClick={() => { setHref(editor?.getAttributes("link").href ?? ""); setLinkOpen(!linkOpen); }}
          className={cn("inline-flex size-7 items-center justify-center rounded-xs text-fg-muted hover:bg-surface-hover hover:text-fg [&>svg]:size-4", editor?.isActive("link") && "bg-accent-subtle text-fg-accent")}>
          <Link2 />
        </button>
        <button type="button" aria-pressed={mode === "markdown"} title="Edit as plain markdown" disabled={!editor} onClick={() => switchMode(mode === "markdown" ? "rich" : "markdown")}
          className={cn("ml-auto inline-flex h-7 items-center gap-1 rounded-xs px-2 text-xs font-semibold text-fg-muted hover:bg-surface-hover hover:text-fg [&>svg]:size-4", mode === "markdown" && "bg-accent-subtle text-fg-accent")}>
          <FileCode2 aria-hidden />Markdown
        </button>
        <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!editor || mode === "markdown"} onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().undo().run()}
          className="inline-flex size-7 items-center justify-center rounded-xs text-fg-muted hover:bg-surface-hover hover:text-fg [&>svg]:size-4"><Undo2 /></button>
      </div>
      {linkOpen && (
        <div className="flex items-center gap-2 border-b border-border p-2">
          <input autoFocus aria-label="Link address" value={href} onChange={(e) => setHref(e.target.value)} placeholder="https://…"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } if (e.key === "Escape") { e.preventDefault(); setLinkOpen(false); editor?.commands.focus(); } }}
            className="h-control-height-sm min-w-0 flex-1 rounded-sm border border-border-input px-2" />
          <Button size="sm" variant="primary" onClick={applyLink}>{href.trim() ? "Apply" : "Remove link"}</Button>
        </div>
      )}
      <div hidden={mode === "markdown"}><EditorContent editor={editor} /></div>
      {loss && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-t border-border bg-warning-subtle px-3 py-2 text-sm text-fg">
          <p className="min-w-0 flex-1">
            Some of this can’t be kept: tables, images and HTML have no place in a description yet.
            {" "}These words would be dropped: <strong>{[...new Set(loss.words)].slice(0, 8).join(", ")}{new Set(loss.words).size > 8 ? "…" : ""}</strong>
          </p>
          <Button size="sm" variant="ghost" onClick={() => setLoss(null)}>Keep editing</Button>
          <Button size="sm" variant="secondary" onClick={() => (loss.then === "save" ? submit(true) : switchMode("rich", true))}>
            {loss.then === "save" ? "Save without them" : "Switch anyway"}
          </Button>
        </div>
      )}
      {mode === "markdown" && (
        <textarea aria-label={`${label} (markdown)`} autoFocus value={shownSource} onChange={(e) => setSource(e.target.value)} spellCheck
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
            if (e.key === "Escape") { e.preventDefault(); onCancel(); }
          }}
          className="block min-h-40 w-full resize-y bg-bg px-3 py-2 font-mono text-sm text-fg outline-none" />
      )}
      {error && <p role="alert" className="px-3 pb-2 text-sm text-fg-danger">{error}</p>}
      <div className="flex items-center gap-2 border-t border-border p-2">
        <Button size="sm" variant="primary" loading={saving} onClick={() => submit()}>Save</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <span className="ml-auto text-xs text-fg-subtle max-sm:hidden">{mode === "markdown" ? "Ctrl+Enter to save · Esc to cancel · Headings, lists, quotes, code and links" : "Ctrl+Enter to save · Esc to cancel · Markdown shortcuts work"}</span>
      </div>
    </div>
  );
}
