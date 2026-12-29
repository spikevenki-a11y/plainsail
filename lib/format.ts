// Fixed locale and an explicit time zone: the server and the browser must print the same text.
// In components, take the zone from useTimeZone().
export function timeAgo(iso: string, timeZone: string, now = Date.now()) {
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return mediumDate(iso, timeZone);
}
export function shortDate(iso: string | null | undefined, timeZone: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", timeZone });
}
export function mediumDate(iso: string | null | undefined, timeZone: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone });
}
/** yyyy-mm-dd for a Date in local time */
export function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function daysLeft(endIso: string | null, now = Date.now()) {
  if (!endIso) return null;
  return Math.ceil((Date.parse(endIso) - now) / 864e5);
}
export const priorityNames = ["Highest", "High", "Medium", "Low", "Lowest"] as const;
