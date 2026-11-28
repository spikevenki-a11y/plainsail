import "server-only";

/** Which sign-in system is active. Real auth wins whenever it's configured. */
export function authMode(): "supabase" | "dev" | "unconfigured" {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) return "supabase";
  // demo login: explicit opt-in, and never on a production deployment
  if (process.env.DEV_LOGIN === "1" && process.env.VERCEL_ENV !== "production") return "dev";
  return "unconfigured";
}
export const siteUrl = () => (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
}
