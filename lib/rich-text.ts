import { z } from "zod";

/*
 * Rich text is stored as a Tiptap/ProseMirror JSON document. This module is the one place that says
 * which nodes, marks and attributes are allowed. The server validates every document against it
 * before saving, and the read-only renderer only knows these types, so no HTML from users is ever
 * stored or injected.
 */
export type RichMark = { type: "bold" | "italic" | "strike" | "code" | "underline" | "link"; attrs?: { href: string } };
export type RichNode = {
  type: "doc" | "paragraph" | "text" | "heading" | "bulletList" | "orderedList" | "listItem" | "blockquote" | "codeBlock" | "hardBreak" | "horizontalRule";
  attrs?: { level?: 1 | 2 | 3; start?: number; language?: string | null };
  content?: RichNode[];
  text?: string;
  marks?: RichMark[];
};

export const MAX_DOC_CHARS = 20000; // plain-text length
export const MAX_DOC_BYTES = 200_000; // JSON size
export const MAX_DOC_DEPTH = 24; // lists in quotes in lists… far beyond what the editor makes

/** Depth of nested `content`, counted without recursion so hostile input can't blow the stack. */
function depthOf(input: unknown): number {
  let max = 0; const stack: [unknown, number][] = [[input, 1]];
  while (stack.length) {
    const [n, d] = stack.pop()!;
    if (d > max) max = d;
    if (d > MAX_DOC_DEPTH) return d;
    const c = (n as { content?: unknown })?.content;
    if (Array.isArray(c)) for (const x of c) stack.push([x, d + 1]);
  }
  return max;
}

const safeHref = z.string().max(2000).refine((h) => /^(https?:\/\/|mailto:)/i.test(h), "Links must start with http://, https:// or mailto:");
const mark = z.discriminatedUnion("type", [
  z.object({ type: z.enum(["bold", "italic", "strike", "code", "underline"]), attrs: z.object({}).passthrough().optional() }).strict().transform(({ type }) => ({ type })),
  z.object({ type: z.literal("link"), attrs: z.object({ href: safeHref }).passthrough().transform((a) => ({ href: a.href })) }),
]);
const node: z.ZodType<RichNode> = z.lazy(() =>
  z.object({
    type: z.enum(["doc", "paragraph", "text", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock", "hardBreak", "horizontalRule"]),
    attrs: z.object({
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
      start: z.number().int().min(0).max(100000).optional(),
      language: z.string().max(30).regex(/^[\w+#.-]*$/).nullable().optional(),
    }).passthrough().transform((a) => ({ ...(a.level ? { level: a.level } : {}), ...(a.start !== undefined ? { start: a.start } : {}), ...(a.language ? { language: a.language } : {}) })).optional(),
    content: z.array(node).max(5000).optional(),
    text: z.string().max(MAX_DOC_CHARS).optional(),
    marks: z.array(mark).max(10).optional(),
  }).strict(),
) as z.ZodType<RichNode>;

/** Validates and strips unknown attributes. Returns the clean doc or a readable error. */
export function parseDoc(input: unknown): { ok: true; doc: RichNode; text: string } | { ok: false; error: string } {
  if (depthOf(input) > MAX_DOC_DEPTH) return { ok: false, error: "That description is nested too deeply. Flatten some lists or quotes." };
  if (JSON.stringify(input ?? null).length > MAX_DOC_BYTES) return { ok: false, error: "That description is too long." };
  const r = node.safeParse(input);
  if (!r.success) return { ok: false, error: r.error.issues.find((i) => i.message.startsWith("Links"))?.message ?? "That description has formatting we don’t support." };
  if (r.data.type !== "doc") return { ok: false, error: "That description has formatting we don’t support." };
  const text = docToText(r.data);
  if (text.length > MAX_DOC_CHARS) return { ok: false, error: `Descriptions are limited to ${MAX_DOC_CHARS.toLocaleString()} characters.` };
  return { ok: true, doc: r.data, text };
}

const BLOCKS = new Set(["paragraph", "heading", "listItem", "blockquote", "codeBlock", "horizontalRule"]);
/** Plain text for search and for previews: blocks become lines. */
export function docToText(n: RichNode | null | undefined): string {
  if (!n) return "";
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  const inner = (n.content ?? []).map(docToText).join(n.type === "doc" || n.type.endsWith("List") || n.type === "blockquote" || n.type === "listItem" ? "\n" : "");
  return BLOCKS.has(n.type) ? inner.replace(/\n+$/, "") : inner.replace(/\n{3,}/g, "\n\n").trim();
}

/** Older plain-text descriptions (and the Create dialog's textarea) become paragraphs. */
export function textToDoc(text: string): RichNode {
  const paras = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return {
    type: "doc",
    content: paras.filter((p) => p.trim()).map((p) => ({
      type: "paragraph",
      content: p.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" as const }] : []), ...(line ? [{ type: "text" as const, text: line }] : [])]),
    })),
  };
}
export const isEmptyDoc = (d: RichNode | null | undefined) => !docToText(d).trim();

/**
 * Words in markdown source that wouldn't survive conversion to a document (tables, raw HTML,
 * anything the schema has no place for). Markdown syntax itself (link URLs, list numbers, code
 * fence languages, task boxes, tags around kept text) isn't counted. Returns the lost words.
 */
export function wordsLost(markdown: string, doc: RichNode | null | undefined): string[] {
  const src = markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")          // [text](url), ![alt](url) → text / alt
    .replace(/<(https?:|mailto:)[^>]*>/gi, "")          // <https://autolinks>
    .replace(/^\s*(```|~~~)[^\n]*$/gm, "")              // fences and their language
    .replace(/^\s*(\d+[.)]|[-*+])\s+(\[[ xX]\]\s+)?/gm, "") // list markers, task boxes
    .replace(/<\/?(u|s|del|ins|em|strong|b|i|code|br|p)\b[^>]*>/gi, ""); // tags around text the doc keeps
  const count = (s: string) => {
    const m = new Map<string, number>();
    for (const w of s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) m.set(w, (m.get(w) ?? 0) + 1);
    return m;
  };
  const have = count(docToText(doc)), lost: string[] = [];
  for (const [w, n] of count(src)) for (let i = have.get(w) ?? 0; i < n; i++) lost.push(w);
  return lost;
}
