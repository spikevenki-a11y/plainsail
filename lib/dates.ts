// Calendar-day maths on yyyy-mm-dd strings. Everything is done in UTC so a day never shifts with the clock.
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(ms(day) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (from: string, to: string) => Math.round((ms(to) - ms(from)) / 864e5);
/** The Monday on or before a day. */
export const mondayOf = (day: string) => addDays(day, -((new Date(ms(day)).getUTCDay() + 6) % 7));
/** Today's date in a person's time zone (UTC if the zone isn't recognised). */
export function todayIn(timeZone: string) {
  const f = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try { return f(timeZone); } catch { return f("UTC"); }
}
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Whole weeks, Monday first, that cover a yyyy-mm month. */
export function monthDays(month: string) {
  const first = mondayOf(`${month}-01`), nextMonth = `${addMonths(month, 1)}-01`;
  const out: string[] = [];
  for (let d = first; d < nextMonth || out.length % 7; d = addDays(d, 1)) out.push(d);
  return out;
}
// fixed locale: the server and the browser must print the same text
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en", { ...o, timeZone: "UTC" }); return (day: string) => f.format(new Date(ms(day))); };
export const dayLabel = fmt({ month: "short", day: "numeric" });
export const longDay = fmt({ weekday: "long", month: "long", day: "numeric" });
export const monthLabel = fmt({ month: "long", year: "numeric" });
export const shortMonth = fmt({ month: "short", year: "numeric" });
