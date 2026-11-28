"use client";
// Client-side entry for server actions: same names and signatures, plus a router refresh after
// every successful mutation so the screen shows fresh server data.
import * as a from "./actions";

let refresher: (() => void) | null = null;
/** Called once by AppShell with router.refresh. */
export function registerRefresh(fn: () => void) { refresher = fn; }

type AnyFn = (...args: never[]) => Promise<unknown>;
function wrap<F extends AnyFn>(fn: F): F {
  return (async (...args: Parameters<F>) => {
    const r = await fn(...args);
    if (r && typeof r === "object" && "ok" in r && (r as { ok: boolean }).ok) refresher?.();
    return r;
  }) as F;
}

export const signInAs = a.signInAs;
export const signInWithEmail = a.signInWithEmail;
export const signUp = a.signUp;
export const signOut = a.signOut;
export const resetDemo = a.resetDemo;
export const onboard = a.onboard;
export const checkKey = a.checkKey;
export const createSpace = wrap(a.createSpace);
export const inviteMembers = wrap(a.inviteMembers);
export const createWorkItem = wrap(a.createWorkItem);
export const updateWorkItem = wrap(a.updateWorkItem);
export const rankItems = wrap(a.rankItems);
export const moveCard = wrap(a.moveCard);
export const deleteWorkItem = wrap(a.deleteWorkItem);
export const restoreWorkItem = wrap(a.restoreWorkItem);
export const addComment = wrap(a.addComment);
export const toggleWatch = wrap(a.toggleWatch);
export const markNotificationsRead = wrap(a.markNotificationsRead);
export const getSprintSummary = a.getSprintSummary;
export const createSprint = wrap(a.createSprint);
export const updateSprint = wrap(a.updateSprint);
export const deleteSprint = wrap(a.deleteSprint);
export const startSprint = wrap(a.startSprint);
export const completeSprint = wrap(a.completeSprint);
export const searchItems = a.searchItems;
