"use client";
import { timeAgo, shortDate } from "@/lib/format";

/** Relative time in the viewer's clock and locale. Server and client clocks differ by a moment, so hydration text may differ. */
export function RelTime({ iso, withDate }: { iso: string; withDate?: boolean }) {
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString()} suppressHydrationWarning>
      {timeAgo(iso)}{withDate ? ` · ${shortDate(iso)}` : ""}
    </time>
  );
}
/** Greeting by the viewer's local hour. */
export function Greeting({ name }: { name: string }) {
  const h = new Date().getHours();
  return <span suppressHydrationWarning>{h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, {name}</span>;
}
