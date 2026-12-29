"use client";
// Client-side entry for server actions: same names and signatures, plus a router refresh after
// every successful mutation so the screen shows fresh server data.
import * as a from "./actions";

let refresher: (() => void) | null = null;
/** Called once by AppShell with router.refresh. */
export function registerRefresh(fn: () => void) { refresher = fn; }

type AnyFn = (...args: never[]) => Promise<unknown>;
export const OFFLINE_MESSAGE = "We couldn’t reach Plainsail, so this wasn’t saved. Check your connection and try again.";
/** Never throws: a dropped connection becomes { ok: false } so screens roll back and say so. */
async function safe<R>(p: Promise<R>): Promise<R> {
  try { return await p; }
  catch (e) {
    // redirects thrown by server actions must keep propagating
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
    return { ok: false, error: OFFLINE_MESSAGE } as R;
  }
}
function wrap<F extends AnyFn>(fn: F): F {
  return (async (...args: Parameters<F>) => {
    const r = await safe(fn(...args));
    if (r && typeof r === "object" && "ok" in r && (r as { ok: boolean }).ok) refresher?.();
    return r;
  }) as F;
}

export const onboard = a.onboard;
export const checkKey: typeof a.checkKey = (...args) => safe(a.checkKey(...args));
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
export const getSprintSummary: typeof a.getSprintSummary = (...args) => safe(a.getSprintSummary(...args));
export const createSprint = wrap(a.createSprint);
export const updateSprint = wrap(a.updateSprint);
export const deleteSprint = wrap(a.deleteSprint);
export const startSprint = wrap(a.startSprint);
export const completeSprint = wrap(a.completeSprint);
export const searchItems: typeof a.searchItems = (...args) => safe(a.searchItems(...args));
export const updateSpaceSettings = wrap(a.updateSpaceSettings);
export const setSpaceRole = wrap(a.setSpaceRole);
export const setOrgRole = wrap(a.setOrgRole);
export const removeOrgMember = wrap(a.removeOrgMember);
export const revokeInvite = wrap(a.revokeInvite);
export const saveFilter = wrap(a.saveFilter);
export const deleteFilter = wrap(a.deleteFilter);
export const requestAttachmentUpload: typeof a.requestAttachmentUpload = (...args) => safe(a.requestAttachmentUpload(...args));
export const confirmAttachment = wrap(a.confirmAttachment);
export const deleteAttachment = wrap(a.deleteAttachment);
export const addLink = wrap(a.addLink);
export const removeLink = wrap(a.removeLink);
export const updateSpaceFields = wrap(a.updateSpaceFields);
export const setTypeDefaults = wrap(a.setTypeDefaults);
export const addStatus = wrap(a.addStatus);
export const updateStatus = wrap(a.updateStatus);
export const deleteStatus = wrap(a.deleteStatus);
export const reorderStatuses = wrap(a.reorderStatuses);
export const saveTransitions = wrap(a.saveTransitions);
export const addColumn = wrap(a.addColumn);
export const updateColumn = wrap(a.updateColumn);
export const reorderColumns = wrap(a.reorderColumns);
export const deleteColumn = wrap(a.deleteColumn);
export const setStatusColumn = wrap(a.setStatusColumn);
