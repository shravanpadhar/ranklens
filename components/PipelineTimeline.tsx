import type { SearchResponse } from "@/lib/types";

const STAGES: { key: keyof SearchResponse["timings"]; label: string; color: string }[] = [
  { key: "embed_ms", label: "Embed query", color: "color-mix(in srgb, var(--dense) 45%, var(--surface))" },
  { key: "dense_ms", label: "Dense ANN", color: "var(--dense)" },
  { key: "sparse_ms", label: "Sparse BM25", color: "var(--sparse)" },
  { key: "fusion_ms", label: "Fusion (RRF)", color: "var(--muted)" },
  { key: "rescoring_ms", label: "Rescoring (batch #2)", color: "color-mix(in srgb, var(--dense) 50%, var(--sparse))" },
  { key: "features_ms", label: "Features", color: "color-mix(in srgb, var(--accent) 55%, var(--surface))" },
  { key: "rank_ms", label: "LightGBM rank", color: "var(--accent)" },
];

/**
 * Horizontal bar of stage timings with a text list for screen readers.
 * Dense and sparse run in parallel, so the bar shows each stage's own duration (not wall time).
 */
export function PipelineTimeline({ data, loading }: { data: SearchResponse | null; loading?: boolean }) {
  if (loading || !data) {
    return (
      <div aria-hidden className="space-y-3">
        <div className="flex h-3 gap-1 overflow-hidden rounded">
          {STAGES.map((s, i) => (
            <div key={s.key} className="stage-anim h-full flex-1 rounded-sm opacity-60" style={{ background: s.color, animationDelay: `${i * 180}ms` }} />
          ))}
        </div>
        <div className="skeleton h-4 w-2/3" />
      </div>
    );
  }

  const stages = STAGES.filter((s) => data.timings[s.key] !== undefined).map((s) => ({ ...s, ms: data.timings[s.key] as number }));
  const sum = stages.reduce((a, s) => a + s.ms, 0) || 1;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[14px] font-medium">Pipeline</h2>
        <span className="font-mono text-[14px]">
          {data.cached ? "cached · " : ""}
          {data.timings.total_ms.toFixed(0)} ms total
        </span>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden>
        {stages.map((s) => (
          <div key={s.key} className="stage-anim h-full rounded-sm" style={{ width: `${Math.max(2, (s.ms / sum) * 100)}%`, background: s.color }} />
        ))}
      </div>
      <ul className="space-y-1 text-[14px]">
        {stages.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
            <span className="font-mono">{s.ms.toFixed(1)} ms</span>
          </li>
        ))}
      </ul>
      <p className="font-mono text-[12px] text-muted">
        dense {data.counts.dense} · bm25 {data.counts.sparse} · union {data.counts.union}
      </p>
      <p className="text-[12px] text-muted">Dense and BM25 run in parallel after the embedding; bars show each stage&apos;s own time.</p>
    </div>
  );
}
