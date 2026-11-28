"use client";
import { useSyncExternalStore } from "react";

/** A boolean kept in localStorage, read safely (storage can throw or be empty). Server renders `fallback`. */
export function useLocalFlag(key: string, fallback = false): [boolean, (v: boolean) => void] {
  const read = () => { try { const v = localStorage.getItem(key); return v == null ? fallback : v === "1"; } catch { return fallback; } };
  const subscribe = (cb: () => void) => { window.addEventListener("storage", cb); window.addEventListener("local-flag", cb); return () => { window.removeEventListener("storage", cb); window.removeEventListener("local-flag", cb); }; };
  const value = useSyncExternalStore(subscribe, read, () => fallback);
  const set = (v: boolean) => { try { localStorage.setItem(key, v ? "1" : "0"); } catch {} window.dispatchEvent(new Event("local-flag")); };
  return [value, set];
}
/** True when the viewport is narrower than the md breakpoint. */
export function useNarrow() {
  const q = "(max-width: 767px)";
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(q); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(q).matches, () => false,
  );
}
