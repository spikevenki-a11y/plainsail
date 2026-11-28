import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Signed, non-expiring token for one-click unsubscribe links: "<userId>.<hmac>".
const secret = () => {
  const s = process.env.APP_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("APP_SECRET is not set");
  return s ?? "dev-only-secret";
};
const mac = (v: string) => createHmac("sha256", secret()).update(`unsubscribe:${v}`).digest("base64url");
export const signUnsubscribe = (userId: string) => `${userId}.${mac(userId)}`;
export function verifyUnsubscribe(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
