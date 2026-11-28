export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh items-start justify-center bg-surface px-4 py-12 sm:items-center">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold">
          <span className="flex size-8 items-center justify-center rounded-sm bg-accent text-on-accent" aria-hidden>A</span> App
        </div>
        <div className="rounded-md bg-bg p-6 shadow-card sm:p-8">
          <h1 className="text-center text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-center text-fg-muted">{subtitle}</p>}
          {children}
        </div>
      </div>
    </main>
  );
}
export function Notice({ tone, children }: { tone: "ok" | "err" | "info"; children: React.ReactNode }) {
  const cls = tone === "ok" ? "bg-success-subtle text-fg-success" : tone === "err" ? "bg-danger-subtle text-fg-danger" : "bg-info-subtle text-fg-info";
  return <p role={tone === "err" ? "alert" : "status"} className={`mt-4 rounded-sm px-3 py-2 ${cls}`}>{children}</p>;
}
