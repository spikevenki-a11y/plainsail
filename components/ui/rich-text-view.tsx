import { Fragment } from "react";
import { cn } from "@/lib/cn";
import type { RichMark, RichNode } from "@/lib/rich-text";

/* Read-only renderer: builds React elements from the allow-listed document, never HTML strings. */
function renderMarks(text: string, marks: RichMark[] = [], key: number) {
  return marks.reduce<React.ReactNode>((child, m, i) => {
    const k = `${key}-${i}`;
    switch (m.type) {
      case "bold": return <strong key={k}>{child}</strong>;
      case "italic": return <em key={k}>{child}</em>;
      case "strike": return <s key={k}>{child}</s>;
      case "underline": return <u key={k}>{child}</u>;
      case "code": return <code key={k}>{child}</code>;
      case "link": return /^(https?:\/\/|mailto:)/i.test(m.attrs?.href ?? "") ? <a key={k} href={m.attrs!.href} target="_blank" rel="noopener noreferrer nofollow">{child}</a> : child;
      default: return child;
    }
  }, text);
}
function renderNode(n: RichNode, key: number): React.ReactNode {
  const kids = (n.content ?? []).map((c, i) => renderNode(c, i));
  switch (n.type) {
    case "doc": return <Fragment key={key}>{kids}</Fragment>;
    case "paragraph": return <p key={key}>{kids.length ? kids : <br />}</p>;
    case "text": return <Fragment key={key}>{renderMarks(n.text ?? "", n.marks, key)}</Fragment>;
    case "hardBreak": return <br key={key} />;
    case "heading": { const H = (`h${Math.min(3, Math.max(1, n.attrs?.level ?? 2)) + 2}`) as "h3" | "h4" | "h5"; return <H key={key}>{kids}</H>; }
    case "bulletList": return <ul key={key}>{kids}</ul>;
    case "orderedList": return <ol key={key} start={n.attrs?.start}>{kids}</ol>;
    case "listItem": return <li key={key}>{kids}</li>;
    case "blockquote": return <blockquote key={key}>{kids}</blockquote>;
    case "codeBlock": return <pre key={key}><code>{(n.content ?? []).map((c) => c.text ?? "").join("")}</code></pre>;
    case "horizontalRule": return <hr key={key} />;
    default: return null;
  }
}
export function RichTextView({ doc, className }: { doc: RichNode; className?: string }) {
  return <div className={cn("rich-text", className)}>{renderNode(doc, 0)}</div>;
}
