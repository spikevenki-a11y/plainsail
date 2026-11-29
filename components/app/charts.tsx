"use client";
import { useId, useRef, useState } from "react";

/*
 * Small SVG charts following the dataviz rules: one y-axis, recessive 1px solid grid, 2px lines,
 * ≥8px end markers with a 2px surface ring, columns ≤24px with a 4px rounded data end, a 2px gap
 * between neighbouring columns, legend for ≥2 series, text in text tokens (never the series colour),
 * a hover/focus tooltip, and a table view so nothing depends on colour or a mouse.
 */
const W = 720, H = 260, M = { top: 16, right: 24, bottom: 32, left: 40 };
const iw = W - M.left - M.right, ih = H - M.top - M.bottom;

function niceMax(v: number) {
  if (v <= 0) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
const ticks = (max: number) => [0, max / 4, max / 2, (3 * max) / 4, max].map((t) => Math.round(t * 10) / 10);
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

function Legend({ items }: { items: { label: string; swatch: React.ReactNode }[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-sm text-fg-muted" aria-label="Legend">
      {items.map((i) => <li key={i.label} className="flex items-center gap-1.5"><svg width="16" height="10" aria-hidden>{i.swatch}</svg>{i.label}</li>)}
    </ul>
  );
}
function Tip({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  const left = x > W * 0.65;
  return (
    <div role="status" className="pointer-events-none absolute z-(--z-tooltip) min-w-36 rounded-sm bg-surface-overlay px-3 py-2 text-sm shadow-pop"
      style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, transform: `translate(${left ? "calc(-100% - 12px)" : "12px"}, -50%)` }}>
      {children}
    </div>
  );
}
function TableToggle({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="text-sm text-fg-accent hover:underline">
        {open ? "Hide the data table" : "Show as a table"}
      </button>
      <div id={id} hidden={!open} className="mt-2 overflow-x-auto rounded-sm border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{head.map((h) => <th key={h} scope="col" className="bg-surface px-3 py-1.5 text-left font-semibold text-fg-muted">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-border">{r.map((c, j) => <td key={j} className="px-3 py-1.5">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Burndown: remaining points per day, with the straight ideal line as a guide. */
export function BurndownChart({ data, title }: { data: { day: string; remaining: number | null; ideal: number }[]; title: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.ideal, d.remaining ?? 0))));
  const x = (i: number) => M.left + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => M.top + ih - (v / max) * ih;
  const real = data.map((d, i) => ({ ...d, i })).filter((d) => d.remaining != null) as { day: string; remaining: number; ideal: number; i: number }[];
  const path = real.map((d, k) => `${k ? "L" : "M"}${x(d.i)},${y(d.remaining)}`).join(" ");
  const ideal = data.length ? `M${x(0)},${y(data[0].ideal)} L${x(data.length - 1)},${y(0)}` : "";
  const lastReal = real.at(-1);
  const labelEvery = Math.max(1, Math.ceil(data.length / 7));
  const summary = lastReal ? `${title}: ${fmt(lastReal.remaining)} points remaining on ${shortDay(lastReal.day)}, ideal ${fmt(lastReal.ideal)}.` : `${title}: no data yet.`;
  const pick = (clientX: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - M.left) / iw) * (data.length - 1)))));
  };
  const h = hover != null ? data[hover] : null;
  return (
    <figure>
      <Legend items={[
        { label: "Remaining points", swatch: <line x1="0" y1="5" x2="16" y2="5" stroke="var(--c-chart-1)" strokeWidth="2" /> },
        { label: "Ideal pace", swatch: <line x1="0" y1="5" x2="16" y2="5" stroke="var(--c-text-subtle)" strokeWidth="1.5" strokeDasharray="4 3" /> },
      ]} />
      <div className="relative mt-2 overflow-x-auto"><div className="relative min-w-[600px]">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" role="img" aria-label={summary} tabIndex={0}
          onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
          onFocus={() => setHover(lastReal?.i ?? 0)}
          onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); setHover((v) => Math.min(data.length - 1, (v ?? -1) + 1)); } if (e.key === "ArrowLeft") { e.preventDefault(); setHover((v) => Math.max(0, (v ?? 1) - 1)); } if (e.key === "Escape") setHover(null); }}>
          {ticks(max).map((t) => (
            <g key={t}>
              <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="var(--c-chart-grid)" strokeWidth="1" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-muted text-[11px]">{fmt(t)}</text>
            </g>
          ))}
          {data.map((d, i) => (i % labelEvery === 0 || i === data.length - 1) && (
            <text key={d.day} x={x(i)} y={H - 10} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="fill-fg-muted text-[11px]">{shortDay(d.day)}</text>
          ))}
          <path d={ideal} fill="none" stroke="var(--c-text-subtle)" strokeWidth="1.5" strokeDasharray="4 3" />
          <path d={path} fill="none" stroke="var(--c-chart-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {h && <line x1={x(hover!)} x2={x(hover!)} y1={M.top} y2={M.top + ih} stroke="var(--c-border-strong)" strokeWidth="1" />}
          {h?.remaining != null && <circle cx={x(hover!)} cy={y(h.remaining)} r="4" fill="var(--c-chart-1)" stroke="var(--c-bg)" strokeWidth="2" />}
          {lastReal && !h && (
            <>
              <circle cx={x(lastReal.i)} cy={y(lastReal.remaining)} r="4" fill="var(--c-chart-1)" stroke="var(--c-bg)" strokeWidth="2" />
              <text x={x(lastReal.i) + (lastReal.i > data.length * 0.8 ? -8 : 8)} y={y(lastReal.remaining) - 10} textAnchor={lastReal.i > data.length * 0.8 ? "end" : "start"} className="fill-fg text-[12px] font-semibold">{fmt(lastReal.remaining)} left</text>
            </>
          )}
        </svg>
        {h && (
          <Tip x={x(hover!)} y={y(h.remaining ?? h.ideal)}>
            <p className="font-semibold">{shortDay(h.day)}</p>
            <p>{h.remaining == null ? "Not reached yet" : `${fmt(h.remaining)} points remaining`}</p>
            <p className="text-fg-muted">Ideal: {fmt(h.ideal)}</p>
          </Tip>
        )}
      </div></div>
      <figcaption className="sr-only">{summary} Use the arrow keys on the chart to read each day.</figcaption>
      <TableToggle caption={title} head={["Day", "Remaining points", "Ideal"]} rows={data.map((d) => [shortDay(d.day), d.remaining == null ? "–" : fmt(d.remaining), fmt(d.ideal)])} />
    </figure>
  );
}

/** Velocity: committed vs completed points per finished sprint, oldest first. */
export function VelocityChart({ data }: { data: { sprintId: string; name: string; committed: number; completed: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.committed, d.completed])));
  const band = iw / Math.max(1, data.length);
  const bw = Math.min(24, (band - 16) / 2);
  const y = (v: number) => M.top + ih - (v / max) * ih;
  const col = (cx: number, v: number, color: string) => {
    const top = y(v), base = M.top + ih, h = Math.max(0, base - top), r = Math.min(4, h);
    if (h <= 0) return null;
    return <path d={`M${cx},${base} V${top + r} Q${cx},${top} ${cx + r},${top} H${cx + bw - r} Q${cx + bw},${top} ${cx + bw},${top + r} V${base} Z`} fill={color} />;
  };
  const avg = data.length ? data.reduce((a, d) => a + d.completed, 0) / data.length : 0;
  const summary = data.length ? `Velocity over ${data.length} finished ${data.length === 1 ? "sprint" : "sprints"}: on average ${fmt(Math.round(avg * 10) / 10)} points completed per sprint.` : "Velocity: no finished sprints yet.";
  return (
    <figure>
      <Legend items={[
        { label: "Committed at start", swatch: <rect width="16" height="10" rx="2" fill="var(--c-chart-2)" /> },
        { label: "Completed", swatch: <rect width="16" height="10" rx="2" fill="var(--c-chart-1)" /> },
      ]} />
      <div className="relative mt-2 overflow-x-auto"><div className="relative min-w-[600px]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={summary}>
          {ticks(max).map((t) => (
            <g key={t}>
              <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="var(--c-chart-grid)" strokeWidth="1" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-muted text-[11px]">{fmt(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = M.left + band * i + band / 2;
            return (
              <g key={d.sprintId}>
                {col(cx - bw - 1, d.committed, "var(--c-chart-2)")}
                {col(cx + 1, d.completed, "var(--c-chart-1)")}
                {d.completed > 0 && <text x={cx + 1 + bw / 2} y={y(d.completed) - 6} textAnchor="middle" className="fill-fg text-[11px] font-semibold">{fmt(d.completed)}</text>}
                <text x={cx} y={H - 10} textAnchor="middle" className="fill-fg-muted text-[11px]">{d.name.replace(/^.* Sprint /, "Sprint ")}</text>
                {/* hit target larger than the marks */}
                <rect x={cx - band / 2} y={M.top} width={band} height={ih} fill="transparent" tabIndex={0} role="button" aria-label={`${d.name}: committed ${fmt(d.committed)}, completed ${fmt(d.completed)} points`}
                  onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="outline-none" />
                {hover === i && <rect x={cx - bw - 5} y={M.top} width={bw * 2 + 10} height={ih} rx="4" fill="none" stroke="var(--c-focus)" strokeWidth="2" pointerEvents="none" />}
              </g>
            );
          })}
        </svg>
        {hover != null && (
          <Tip x={M.left + band * hover + band / 2} y={y(Math.max(data[hover].committed, data[hover].completed))}>
            <p className="font-semibold">{data[hover].name}</p>
            <p>Committed: {fmt(data[hover].committed)}</p>
            <p>Completed: {fmt(data[hover].completed)}</p>
          </Tip>
        )}
      </div></div>
      <TableToggle caption="Velocity" head={["Sprint", "Committed", "Completed"]} rows={data.map((d) => [d.name, fmt(d.committed), fmt(d.completed)])} />
    </figure>
  );
}
