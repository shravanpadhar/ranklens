import type { SearchResult } from "@/lib/types";
import { Badge, fmt } from "./ui";

export function ScoreBreakdown({ r }: { r: SearchResult }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Scores">
      {r.scores.dense !== null && (
        <li>
          <Badge tone="dense">dense {fmt(r.scores.dense)}</Badge>
        </li>
      )}
      {r.scores.bm25 !== null && (
        <li>
          <Badge tone="sparse">BM25 {fmt(r.scores.bm25, 2)}</Badge>
        </li>
      )}
      {r.scores.rrf !== null && (
        <li>
          <Badge>RRF {fmt(r.scores.rrf, 4)}</Badge>
        </li>
      )}
      {r.scores.ltr !== null && (
        <li>
          <Badge tone="accent">LTR {fmt(r.scores.ltr)}</Badge>
        </li>
      )}
      <li>
        <Badge>
          pid {r.pid}
        </Badge>
      </li>
    </ul>
  );
}
