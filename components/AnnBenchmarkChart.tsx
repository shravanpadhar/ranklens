import type { AnnRow } from "@/lib/metricsData";

const COLORS: Record<string, string> = {
  "Flat (exact)": "var(--ink)",
  HNSW: "var(--accent)",
  "IVF-Flat": "var(--dense)",
  "IVF-PQ": "var(--sparse)",
};

/** Recall@10 vs QPS (log x) scatter, lightweight SVG. The data table sits next to it on the page. */
export function AnnBenchmarkChart({ rows }: { rows: AnnRow[] }) {
  const W = 640;
  const H = 300;
  const P = { l: 52, r: 16, t: 16, b: 44 };
  const qps = rows.map((r) => r.qps).filter((v) => v > 0);
  const lo = Math.log10(Math.min(...qps)) - 0.1;
  const hi = Math.log10(Math.max(...qps)) + 0.1;
  const rMin = Math.min(0.5, ...rows.map((r) => r.recall_at_10));
  const x = (v: number) => P.l + ((Math.log10(v) - lo) / (hi - lo)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - rMin) / (1 - rMin)) * (H - P.t - P.b);
  const ticksX = Array.from({ length: Math.ceil(hi) - Math.floor(lo) + 1 }, (_, i) => 10 ** (Math.floor(lo) + i)).filter((t) => Math.log10(t) >= lo && Math.log10(t) <= hi);
  const ticksY = [rMin, (rMin + 1) / 2, 1];
  const best = rows.filter((r) => r.index === "HNSW").sort((a, b) => b.qps - a.qps).find((r) => r.recall_at_10 >= 0.95);

  return (
    <figure className="rounded-[10px] border border-line bg-surface p-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`ANN trade-off: recall@10 versus queries per second for ${rows.length} index settings.${best ? ` Fastest HNSW setting with recall at least 0.95: ${best.params}, ${Math.round(best.qps)} QPS.` : ""}`}
      >
        {ticksY.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--border)" />
            <text x={P.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--font-geist-mono)">
              {t.toFixed(2)}
            </text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text key={t} x={x(t)} y={H - P.b + 18} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="var(--font-geist-mono)">
            {t >= 1000 ? `${t / 1000}k` : t}
          </text>
        ))}
        <text x={(W + P.l) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">
          queries / second (1 CPU thread, log scale) →
        </text>
        <text x={14} y={H / 2} textAnchor="middle" fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${H / 2})`}>
          recall@10 vs exact
        </text>
        {rows.map((r, i) => (
          <circle key={i} cx={x(Math.max(r.qps, 1e-9))} cy={y(r.recall_at_10)} r={5} fill={COLORS[r.index] ?? "var(--muted)"} stroke="var(--surface)" strokeWidth={1.5}>
            <title>{`${r.index} ${r.params}: recall ${r.recall_at_10.toFixed(3)}, ${Math.round(r.qps)} QPS, ${r.memory_mb.toFixed(0)} MB`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-3 text-[12px] text-muted">
        {Object.entries(COLORS).map(([k, c]) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />
            {k}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
