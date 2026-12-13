/** Horizontal bars with the value printed next to each bar (no color-only encoding). */
export function BarList({ items, unit, label }: { items: { name: string; value: number; sub?: string }[]; unit: string; label: string }) {
  const max = Math.max(...items.map((i) => i.value), 1e-9);
  return (
    <figure className="rounded-[10px] border border-line bg-surface p-4">
      <figcaption className="mb-3 text-[14px] text-muted">{label}</figcaption>
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.name} className="grid grid-cols-[minmax(8rem,14rem)_1fr_5.5rem] items-center gap-3 text-[14px]">
            <span className="min-w-0">
              <span className="block truncate">{i.name}</span>
              {i.sub && <span className="block truncate text-[12px] text-muted">{i.sub}</span>}
            </span>
            <span className="h-3 rounded bg-bg" aria-hidden>
              <span className="block h-3 rounded bg-accent" style={{ width: `${(i.value / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono">
              {i.value < 10 ? i.value.toFixed(2) : Math.round(i.value).toLocaleString("en-US")} {unit}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function LatencyChart({ rows }: { rows: { stage: string; ms: number; where: string }[] }) {
  return <BarList label="Offline stage latency (median per query)" unit="ms" items={rows.map((r) => ({ name: r.stage, value: r.ms, sub: r.where }))} />;
}
