import { BRAND } from "@/lib/brand";

/**
 * Plainsail's mark: one sail on a calm line, on a dark spruce tile. Placeholder drawn from the
 * logo brief in replica/brand.md until a designer delivers the final mark; it reads at 16px.
 */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="7" className="fill-brand-ink" />
      <path d="M11 6.5 L11 21 L23.5 21 Z" className="fill-brand-sail" />
      <rect x="7" y="23.5" width="18" height="2" rx="1" className="fill-on-accent" opacity="0.85" />
    </svg>
  );
}

export function Wordmark({ hideNameOnSmall = false }: { hideNameOnSmall?: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
      <Mark />
      <span className={hideNameOnSmall ? "max-sm:sr-only" : undefined}>{BRAND.name}</span>
    </span>
  );
}
