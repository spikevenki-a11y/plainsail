"use client";
import { useSyncExternalStore } from "react";
import { timeAgo, shortDate } from "@/lib/format";

const noSubscribe = () => () => {};
/** The viewer's time zone. UTC on the server and while hydrating, so both print the same text; the browser's zone right after. */
export const useTimeZone = () => useSyncExternalStore(noSubscribe, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "UTC");

/** Relative time in the viewer's clock and time zone. Server and client clocks differ by a moment, so hydration text may differ. */
export function RelTime({ iso, withDate }: { iso: string; withDate?: boolean }) {
  const tz = useTimeZone();
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: tz })} suppressHydrationWarning>
      {timeAgo(iso, tz)}{withDate ? ` · ${shortDate(iso, tz)}` : ""}
    </time>
  );
}
/** Greeting by the viewer's local hour. */
export function Greeting({ name }: { name: string }) {
  const h = new Date().getHours();
  return <span suppressHydrationWarning>{h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, {name}</span>;
}
