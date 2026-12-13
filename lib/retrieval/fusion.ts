// Reciprocal Rank Fusion + candidate union.

export const RRF_K = 60;

export interface Ranked {
  id: number;
  score: number;
}

/** 1-based rank of each id in a list (first occurrence wins). */
export function rankMap(list: readonly Ranked[]): Map<number, number> {
  const m = new Map<number, number>();
  list.forEach((r, i) => {
    if (!m.has(r.id)) m.set(r.id, i + 1);
  });
  return m;
}

/** RRF score Σ 1/(k + rank) over the lists the id appears in. */
export function rrfScores(lists: readonly (readonly Ranked[])[], k: number = RRF_K): Map<number, number> {
  const out = new Map<number, number>();
  for (const list of lists) {
    for (const [id, rank] of rankMap(list)) {
      out.set(id, (out.get(id) ?? 0) + 1 / (k + rank));
    }
  }
  return out;
}

/** Union of ids, in first-seen order across lists. */
export function unionIds(lists: readonly (readonly Ranked[])[]): number[] {
  const seen = new Set<number>();
  for (const list of lists) for (const r of list) seen.add(r.id);
  return [...seen];
}

/** Ids sorted by RRF score desc, ties broken by smaller id (deterministic, same as Python). */
export function rrfRanking(lists: readonly (readonly Ranked[])[], k: number = RRF_K): Ranked[] {
  const s = rrfScores(lists, k);
  return [...s.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score || a.id - b.id);
}
