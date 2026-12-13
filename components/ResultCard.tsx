"use client";

import { highlight } from "@/lib/highlight";
import type { SearchResult } from "@/lib/types";
import { ExplainButton } from "./ExplainButton";
import { FeatureContributions } from "./FeatureContributions";
import { RankDeltaBadge } from "./RankDeltaBadge";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { Badge, Card } from "./ui";

export function Highlighted({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlight(text, q).map((s, i) => (s.match ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </>
  );
}

export function ResultCard({ r, q, showDelta, compact }: { r: SearchResult; q: string; showDelta: boolean; compact?: boolean }) {
  return (
    <Card className="p-4">
      <article aria-label={`Result ${r.rank}`} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[20px] font-semibold text-accent">#{r.rank}</span>
          {showDelta && <RankDeltaBadge delta={r.delta} />}
          {r.ranks.dense !== null && <Badge tone="dense">dense #{r.ranks.dense}</Badge>}
          {r.ranks.bm25 !== null && <Badge tone="sparse">bm25 #{r.ranks.bm25}</Badge>}
        </div>
        <p className={compact ? "line-clamp-4 text-[14px]" : "text-[16px]"}>
          <Highlighted text={r.text} q={q} />
        </p>
        <ScoreBreakdown r={r} />
        {!compact && r.contributions && (
          <details className="group">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-[14px] font-medium text-accent [&::-webkit-details-marker]:hidden">
              Why here? <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="mt-2 space-y-4">
              <FeatureContributions items={r.contributions} />
              <ExplainButton q={q} r={r} />
            </div>
          </details>
        )}
      </article>
    </Card>
  );
}
