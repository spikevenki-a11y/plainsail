"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

const examples = ["assignee:me status:\"in progress\"", "type:bug priority:high", "sprint:active label:mobile", "project:WEB checkout"];

export function SearchForm({ q, error }: { q: string; error?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(q);
  const go = (v: string) => router.push(`/search?q=${encodeURIComponent(v)}`);
  return (
    <form className="mt-3" onSubmit={(e) => { e.preventDefault(); go(value); }}>
      <div className="flex gap-2">
        <Input aria-label="Search query" value={value} onChange={(e) => setValue(e.target.value)} className="font-mono" placeholder='e.g. assignee:me status:"in progress"'
          aria-invalid={!!error || undefined} aria-describedby={error ? "q-err" : "q-help"} inputSize="lg" />
        <Button type="submit" variant="primary" size="lg">Search</Button>
      </div>
      {error ? <p id="q-err" role="alert" className="mt-1 text-sm text-fg-danger">{error}</p> : (
        <p id="q-help" className="mt-1 text-sm text-fg-muted">
          Fields: status, assignee (me, none, a name), type, priority, label, project, sprint (active, none). Try{" "}
          {examples.map((x, i) => <span key={x}>{i > 0 && ", "}<button type="button" className="font-mono text-fg-accent hover:underline" onClick={() => { setValue(x); go(x); }}>{x}</button></span>)}
        </p>
      )}
    </form>
  );
}
