/** Project key from a name: initials for several words, first 4 letters for one. Always starts with a letter. */
export function suggestKey(name: string) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const k = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "").slice(0, 4);
  const key = /^[A-Z]/.test(k) ? k : "S" + k;
  return key.length >= 2 ? key.slice(0, 10) : key ? key + "X" : "";
}
export const KEY_RE = /^[A-Z][A-Z0-9]{1,9}$/;
