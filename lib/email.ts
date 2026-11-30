import { BRAND, EMAIL_COLORS } from "./brand";
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Resend } from "resend";
import { siteUrl } from "./config";

/*
 * Transactional email. Resend when RESEND_API_KEY is set (send from your own verified domain).
 * Without a key, outside production, messages are written to .data/outbox/ so flows can be tested.
 * In production a missing key is an error (the deploy preflight checks for it).
 */
export type Mail = { to: string; subject: string; html: string; text: string; unsubscribe?: string };

export async function sendEmail(m: Mail): Promise<{ id: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? `${BRAND.name} <notifications@example.com>`;
  if (key) {
    const headers: Record<string, string> = {};
    if (m.unsubscribe) { headers["List-Unsubscribe"] = `<${m.unsubscribe}>`; headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"; }
    const { data, error } = await new Resend(key).emails.send({ from, to: m.to, subject: m.subject, html: m.html, text: m.text, headers });
    if (error) throw new Error(`email provider: ${error.name ?? "error"}`);
    return { id: data!.id };
  }
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_TRANSPORT !== "outbox") throw new Error("RESEND_API_KEY is not set");
  const dir = path.join(process.cwd(), ".data", "outbox");
  fs.mkdirSync(dir, { recursive: true });
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ from, ...m }, null, 2));
  return { id };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** One plain, accessible layout: no tracking pixels, readable without images, works in dark mode. */
function layout(title: string, body: string, footer: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>${esc(title)}</title></head>
<body style="margin:0;padding:24px;background:${EMAIL_COLORS.page};font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${EMAIL_COLORS.text}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:${EMAIL_COLORS.card};border-radius:10px;padding:28px" cellpadding="0" cellspacing="0"><tr><td style="font-size:15px;line-height:22px">
${body}
</td></tr></table>
<p style="max-width:560px;font-size:12px;line-height:18px;color:${EMAIL_COLORS.muted};margin:16px auto 0">${footer}</p>
</td></tr></table></body></html>`;
}
const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:${EMAIL_COLORS.button};color:${EMAIL_COLORS.onButton};text-decoration:none;font-weight:600;padding:10px 18px;border-radius:6px">${esc(label)}</a></p>`;

export function inviteEmail(p: { to: string; orgName: string; inviterName: string; token: string }): Mail {
  const link = `${siteUrl()}/invite/${p.token}`;
  const subject = `${p.inviterName} invited you to ${p.orgName} on ${BRAND.name}`;
  return {
    to: p.to, subject,
    html: layout(subject, `<h1 style="font-size:20px;margin:0 0 12px">Join ${esc(p.orgName)}</h1>
<p>${esc(p.inviterName)} added you to their team on ${BRAND.name}, where they plan and track work together.</p>
${button(link, "Accept the invite")}
<p style="color:${EMAIL_COLORS.muted}">The link works for 7 days. If you weren’t expecting this, you can ignore it and nothing will happen.</p>`,
      `Sent to ${esc(p.to)} because a team admin entered this address.`),
    text: `${subject}\n\n${p.inviterName} added you to ${p.orgName} on ${BRAND.name}.\nAccept the invite (valid 7 days): ${link}\n\nIf you weren't expecting this, ignore it.`,
  };
}

export function digestEmail(p: { to: string; name: string; items: { actor: string; text: string; itemKey: string | null }[]; unsubscribeToken: string }): Mail {
  const n = p.items.length;
  const subject = n === 1 ? `${p.items[0].actor} ${p.items[0].text}` : `${n} updates on your work`;
  const unsubscribe = `${siteUrl()}/api/email/unsubscribe?t=${encodeURIComponent(p.unsubscribeToken)}`;
  const rows = p.items.map((i) => {
    const href = i.itemKey ? `${siteUrl()}/browse/${i.itemKey}` : siteUrl();
    return `<li style="margin:0 0 10px"><strong>${esc(i.actor)}</strong> ${esc(i.text)} · <a href="${esc(href)}" style="color:${EMAIL_COLORS.link}">Open</a></li>`;
  }).join("");
  return {
    to: p.to, subject, unsubscribe,
    html: layout(subject, `<p style="margin:0 0 12px">Hi ${esc(p.name.split(" ")[0])},</p><p>Here’s what happened while you were away:</p><ul style="padding-left:18px">${rows}</ul>${button(siteUrl(), "Open your work")}`,
      `${BRAND.name} sends these because you’re watching or were mentioned. <a href="${esc(unsubscribe)}" style="color:${EMAIL_COLORS.muted}">Turn off email notifications</a> or change it in Account settings.`),
    text: `Hi ${p.name.split(" ")[0]},\n\n${p.items.map((i) => `- ${i.actor} ${i.text}${i.itemKey ? ` (${siteUrl()}/browse/${i.itemKey})` : ""}`).join("\n")}\n\nTurn off these emails: ${unsubscribe}`,
  };
}
