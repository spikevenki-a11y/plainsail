import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// teach tailwind-merge our custom font-size names so text-base and text-fg don't clobber each other
const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: ["xs", "sm", "base", "md", "lg", "xl", "display"] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
