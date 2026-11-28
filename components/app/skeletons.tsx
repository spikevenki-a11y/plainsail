import { Skeleton } from "@/components/ui/display";

export function ShellSkeleton() {
  return (
    <div className="flex h-dvh flex-col" aria-busy="true">
      <span className="sr-only" role="status">Loading</span>
      <div className="flex h-topbar-height items-center gap-3 border-b border-border px-3">
        <Skeleton className="size-7" /><Skeleton className="mx-auto h-8 w-full max-w-[560px]" /><Skeleton className="h-8 w-20" /><Skeleton className="size-8 rounded-pill" />
      </div>
      <PageSkeleton />
    </div>
  );
}
export function PageSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 p-6" aria-busy="true">
      <span className="sr-only" role="status">Loading</span>
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-72" />
      <div className="mt-4 flex flex-col gap-2">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
    </div>
  );
}
export function BoardSkeleton() {
  return (
    <div className="flex gap-3 p-6" aria-busy="true">
      <span className="sr-only" role="status">Loading board</span>
      {[4, 3, 2, 3].map((n, c) => (
        <div key={c} className="flex w-board-column-width shrink-0 flex-col gap-2 rounded-md bg-surface-sunken p-2">
          <Skeleton className="h-4 w-24" />
          {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-20 w-full bg-bg" />)}
        </div>
      ))}
    </div>
  );
}
