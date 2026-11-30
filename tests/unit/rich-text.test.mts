// Run: npx tsx tests/unit/rich-text.test.mts
import assert from "node:assert/strict";
import { wordsLost, parseDoc, docToText, textToDoc, isEmptyDoc, type RichNode } from "../../lib/rich-text.ts";
let passed = 0;
const t = (name: string, fn: () => void) => { try { fn(); passed++; console.log("  ✓", name); } catch (e) { console.log("  ✗", name, "\n    ", (e as Error).message); process.exitCode = 1; } };
const doc = (...content: object[]) => ({ type: "doc", content });
const p = (...content: object[]) => ({ type: "paragraph", content });
const text = (s: string, marks?: object[]) => ({ type: "text", text: s, ...(marks ? { marks } : {}) });

t("accepts headings, lists, code, quotes, links", () => {
  const r = parseDoc(doc({ type: "heading", attrs: { level: 2 }, content: [text("Plan")] }, { type: "bulletList", content: [{ type: "listItem", content: [p(text("one", [{ type: "bold" }]))] }] },
    { type: "codeBlock", attrs: { language: "ts" }, content: [text("let x = 1")] }, { type: "blockquote", content: [p(text("quote"))] }, p(text("site", [{ type: "link", attrs: { href: "https://example.com", target: "_blank", rel: "x", class: null } }]))));
  assert.ok(r.ok);
  assert.equal(docToText(r.doc), "Plan\none\nlet x = 1\nquote\nsite");
});
t("strips unknown attributes (link target/rel/class)", () => {
  const r = parseDoc(doc(p(text("a", [{ type: "link", attrs: { href: "https://a.test", target: "_blank", onclick: "x" } }]))));
  assert.ok(r.ok); assert.deepEqual(r.doc.content![0].content![0].marks, [{ type: "link", attrs: { href: "https://a.test" } }]);
});
for (const href of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>", "vbscript:x", "//evil.example", " javascript:x"]) {
  t(`rejects link ${href}`, () => { const r = parseDoc(doc(p(text("x", [{ type: "link", attrs: { href } }])))); assert.equal(r.ok, false); });
}
t("rejects node types it doesn't know (html, image, iframe)", () => {
  for (const type of ["html", "image", "iframe", "script"]) assert.equal(parseDoc(doc({ type, attrs: { src: "x" } })).ok, false);
});
t("rejects unknown marks and unknown top-level keys", () => {
  assert.equal(parseDoc(doc(p(text("x", [{ type: "textStyle", attrs: { color: "red" } }])))).ok, false);
  assert.equal(parseDoc({ ...doc(p(text("x"))), html: "<b>x</b>" }).ok, false);
});
t("rejects a non-doc root and garbage", () => { assert.equal(parseDoc(p(text("x"))).ok, false); assert.equal(parseDoc("hello").ok, false); assert.equal(parseDoc(null).ok, false); });
t("heading level limited to 1–3", () => { assert.equal(parseDoc(doc({ type: "heading", attrs: { level: 6 }, content: [text("x")] })).ok, false); });
t("size limits", () => {
  assert.equal(parseDoc(doc(p(text("x".repeat(20001))))).ok, false);
  const many = doc(...Array.from({ length: 30000 }, () => p(text("lots of text here"))));
  assert.equal(parseDoc(many).ok, false);
});
t("plain text round trip for old descriptions", () => {
  const d = textToDoc("First line\nsecond line\n\nNew paragraph");
  assert.equal(docToText(d), "First line\nsecond line\nNew paragraph");
  assert.ok(isEmptyDoc(textToDoc("   ")));
});

t("BUG-017 wordsLost: plain markdown loses nothing", () => {
  const md = "## Plan\n\n1. measure *first*\n2. then [fix](https://x.test/a)\n\n- [x] done\n\n```ts\nconst x = 1\n```\n\nplain <u>under</u> and ~~struck~~";
  const doc = { type: "doc", content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Plan" }] },
    { type: "orderedList", content: [
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "measure " }, { type: "text", text: "first", marks: [{ type: "italic" }] }] }] },
      { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "then " }, { type: "text", text: "fix", marks: [{ type: "link", attrs: { href: "https://x.test/a" } }] }] }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "done" }] }] }] },
    { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const x = 1" }] },
    { type: "paragraph", content: [{ type: "text", text: "plain " }, { type: "text", text: "under", marks: [{ type: "underline" }] }, { type: "text", text: " and " }, { type: "text", text: "struck", marks: [{ type: "strike" }] }] },
  ] } as RichNode;
  assert.deepEqual(wordsLost(md, doc), []);
});
t("BUG-017 wordsLost: a table and raw HTML are reported", () => {
  const md = "Intro\n\n| name | size |\n|---|---|\n| alpha | 2 |\n\n<script>alert(1)</script>";
  const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Intro" }] }] } as RichNode;
  assert.deepEqual(wordsLost(md, doc).sort(), ["1", "2", "alert", "alpha", "name", "script", "script", "size"].sort());
});
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
