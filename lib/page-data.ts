import "server-only";
import * as data from "@/lib/data";

/** Loads the side-panel item when ?item=KEY-n is in the URL. */
export async function panelItem(uid: string, itemKey?: string | string[]) {
  const k = Array.isArray(itemKey) ? itemKey[0] : itemKey;
  if (!k) return { detail: null, notFoundKey: undefined };
  const d = await data.getItemDetail(uid, k);
  return typeof d === "string" ? { detail: null, notFoundKey: k.toUpperCase() } : { detail: d, notFoundKey: undefined };
}
