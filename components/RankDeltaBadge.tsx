import { Badge } from "./ui";

/** Rank movement vs. hybrid retrieval. Never color-only: arrow + words. */
export function RankDeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) return <Badge tone="accent">new vs hybrid</Badge>;
  if (delta === 0) return <Badge>= same as hybrid</Badge>;
  return delta > 0 ? <Badge tone="up">↑ {delta} from hybrid</Badge> : <Badge tone="down">↓ {-delta} from hybrid</Badge>;
}
