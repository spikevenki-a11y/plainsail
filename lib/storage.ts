import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "./supabase/server";

/*
 * File storage for attachments. Two drivers with one interface:
 *  - "supabase": a private Supabase Storage bucket; browsers upload and download through short-lived signed URLs.
 *  - "local": files under .data/uploads with HMAC-signed upload tokens. Development and tests only:
 *    it must be switched on with STORAGE_DRIVER=local and is refused on a production deployment.
 * Either way the app server checks permissions first and never streams large uploads itself.
 */
export const BUCKET = "attachments";
export { MAX_BYTES, ALLOWED_TYPES, isImage } from "./attachment-rules";

export function storageDriver(): "supabase" | "local" | "none" {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  if (process.env.STORAGE_DRIVER === "local" && process.env.VERCEL_ENV !== "production") return "local";
  return "none";
}

const ROOT = path.join(process.cwd(), ".data", "uploads");
const secret = () => process.env.APP_SECRET ?? "dev-only-secret";
const sign = (payload: string) => createHmac("sha256", secret()).update(`upload:${payload}`).digest("base64url");
/** A signed promise of what a confirmed upload must be: this key, this type, this size, this person. */
export function uploadTicket(key: string, mime: string, size: number, uid: string) {
  return createHmac("sha256", secret()).update(`ticket:${key}|${mime}|${size}|${uid}`).digest("base64url");
}
export function checkTicket(ticket: string, key: string, mime: string, size: number, uid: string) {
  const a = Buffer.from(ticket ?? ""), want = Buffer.from(uploadTicket(key, mime, size, uid));
  return a.length === want.length && timingSafeEqual(a, want);
}
/** The name people see: as typed, minus control characters and path separators. */
export function displayName(name: string) {
  return name.normalize("NFC").replace(/[\/\0-\x1f\x7f]/g, "").replace(/\s+/g, " ").trim().slice(0, 255) || "file";
}
/** Keeps a file name readable but safe as a storage key. */
export function safeName(name: string) {
  const base = name.normalize("NFKC").replace(/[\\/\0-\x1f\x7f]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  return base.replace(/[^\p{L}\p{N} ._()-]/gu, "_").replace(/\.{2,}/g, ".") || "file";
}
const localPath = (key: string) => {
  const p = path.resolve(ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error("bad storage key");
  return p;
};

export async function createUploadUrl(key: string, mime: string, size: number): Promise<{ url: string; method: "PUT"; headers: Record<string, string> }> {
  const d = storageDriver();
  if (d === "supabase") {
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUploadUrl(key);
    if (error || !data) throw new Error("storage: couldn't create upload URL");
    return { url: data.signedUrl, method: "PUT", headers: { "content-type": mime } };
  }
  if (d === "local") {
    const exp = Date.now() + 10 * 60 * 1000;
    const payload = `${key}|${mime}|${size}|${exp}`;
    const token = Buffer.from(payload).toString("base64url") + "." + sign(payload);
    return { url: `/api/attachments/upload?token=${token}`, method: "PUT", headers: { "content-type": mime } };
  }
  throw new Error("Attachments aren’t set up on this server.");
}

/** Local driver: check an upload token. Returns what the upload may contain. */
export function verifyUploadToken(token: string): { key: string; mime: string; size: number } | null {
  const [b, sig] = token.split(".");
  if (!b || !sig) return null;
  const payload = Buffer.from(b, "base64url").toString();
  const a = Buffer.from(sig), want = Buffer.from(sign(payload));
  if (a.length !== want.length || !timingSafeEqual(a, want)) return null;
  const [key, mime, size, exp] = payload.split("|");
  if (Date.now() > Number(exp)) return null;
  return { key, mime, size: Number(size) };
}
export function writeLocal(key: string, bytes: Buffer) {
  const p = localPath(key);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bytes);
}

/** Size of a stored object, or null if it isn't there (used to confirm an upload really happened). */
export async function storedSize(key: string): Promise<number | null> {
  const d = storageDriver();
  if (d === "local") { try { return fs.statSync(localPath(key)).size; } catch { return null; } }
  if (d === "supabase") {
    const dir = key.split("/").slice(0, -1).join("/"), file = key.split("/").at(-1)!;
    const { data } = await supabaseAdmin().storage.from(BUCKET).list(dir, { search: file, limit: 1 });
    const o = data?.find((x) => x.name === file);
    return o ? Number((o.metadata as { size?: number } | null)?.size ?? 0) : null;
  }
  return null;
}

export async function downloadUrlOrStream(key: string, filename: string, inline: boolean): Promise<{ redirect: string } | { stream: Buffer }> {
  const d = storageDriver();
  if (d === "supabase") {
    if (inline) {
      // images are shown from our own origin with our headers (type from the database, nosniff, sandbox CSP)
      const { data, error } = await supabaseAdmin().storage.from(BUCKET).download(key);
      if (error || !data) throw new Error("storage: couldn't read the file");
      return { stream: Buffer.from(await data.arrayBuffer()) };
    }
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(key, 60, { download: filename });
    if (error || !data) throw new Error("storage: couldn't sign download");
    return { redirect: data.signedUrl };
  }
  if (d === "local") return { stream: fs.readFileSync(localPath(key)) };
  throw new Error("Attachments aren’t set up on this server.");
}

export async function removeObjects(keys: string[]) {
  if (!keys.length) return;
  const d = storageDriver();
  if (d === "supabase") await supabaseAdmin().storage.from(BUCKET).remove(keys);
  if (d === "local") for (const k of keys) { try { fs.unlinkSync(localPath(k)); } catch {} }
}
