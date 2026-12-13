import { describe, expect, it } from "vitest";
import { rankMap, rrfRanking, rrfScores, unionIds } from "@/lib/retrieval/fusion";

const dense = [
  { id: 1, score: 0.9 },
  { id: 2, score: 0.8 },
  { id: 3, score: 0.7 },
];
const sparse = [
  { id: 3, score: 12 },
  { id: 4, score: 10 },
];

describe("RRF fusion", () => {
  it("ranks are 1-based", () => {
    expect(rankMap(dense).get(1)).toBe(1);
    expect(rankMap(sparse).get(4)).toBe(2);
  });

  it("sums 1/(60+rank) across lists", () => {
    const s = rrfScores([dense, sparse]);
    expect(s.get(3)).toBeCloseTo(1 / 63 + 1 / 61, 12);
    expect(s.get(1)).toBeCloseTo(1 / 61, 12);
  });

  it("puts the item found by both retrievers first", () => {
    // 3: 1/63 + 1/61, 1: 1/61, then 2 and 4 tie at 1/62 → smaller id first
    expect(rrfRanking([dense, sparse]).map((r) => r.id)).toEqual([3, 1, 2, 4]);
  });

  it("breaks ties by smaller id", () => {
    const r = rrfRanking([[{ id: 9, score: 1 }], [{ id: 5, score: 1 }]]);
    expect(r.map((x) => x.id)).toEqual([5, 9]);
  });

  it("union keeps first-seen order without duplicates", () => {
    expect(unionIds([dense, sparse])).toEqual([1, 2, 3, 4]);
  });
});
