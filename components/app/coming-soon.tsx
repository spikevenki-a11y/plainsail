import { Hammer } from "lucide-react";
import { EmptyState } from "@/components/ui/display";

/** Placeholder for screens that are routed but not built yet. The id matches recon.md. */
export function ComingSoon({ id, title, body }: { id: string; title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col">
      <h1 className="px-6 pt-5 text-lg font-semibold">{title}</h1>
      <div className="flex flex-1 items-center justify-center">
        <EmptyState icon={<Hammer />} title="Not built yet" body={body} />
      </div>
      <p className="px-6 pb-3 text-right font-mono text-xs text-fg-subtle">{id}</p>
    </div>
  );
}
