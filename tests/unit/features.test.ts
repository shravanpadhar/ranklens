import { describe, expect, it } from "vitest";
import fixture from "@/data/fixtures/feature_cases.json";
import spec from "@/data/feature_spec.json";
import { computeFeatures, FEATURE_NAMES, queryContext, type CandidateInput } from "@/lib/ranking/features";

interface PyCand {
  pid: number;
  text: string;
  len: number;
  dense: number | null;
  bm25: number | null;
  dense_rank: number | null;
  bm25_rank: number | null;
}

const toInput = (c: PyCand): CandidateInput => ({
  pid: c.pid,
  text: c.text,
  len: c.len,
  dense: c.dense,
  bm25: c.bm25,
  denseRank: c.dense_rank,
  bm25Rank: c.bm25_rank,
});

describe("features", () => {
  it("names match data/feature_spec.json and the fixture", () => {
    expect([...FEATURE_NAMES]).toEqual(spec.feature_names);
    expect([...FEATURE_NAMES]).toEqual(fixture.feature_names);
  });

  it("every feature matches Python within 1e-6", () => {
    let rows = 0;
    for (const c of fixture.cases) {
      const got = computeFeatures(queryContext(c.query), (c.candidates as PyCand[]).map(toInput));
      got.forEach((row, i) => {
        row.forEach((v, j) => {
          expect(Math.abs(v - c.expected[i][j]), `${c.query} pid=${c.candidates[i].pid} ${FEATURE_NAMES[j]}`).toBeLessThan(1e-6);
        });
        rows++;
      });
    }
    expect(rows).toBeGreaterThan(0);
  });

  it("is fully defined (no NaN) and handles an empty passage", () => {
    const [row] = computeFeatures(queryContext("capital australia"), [
      { pid: 1, text: "", len: 0, dense: null, bm25: null, denseRank: null, bm25Rank: 4 },
    ]);
    expect(row.every(Number.isFinite)).toBe(true);
    expect(row[FEATURE_NAMES.indexOf("first_pos")]).toBe(1);
    expect(row[FEATURE_NAMES.indexOf("dense_rank")]).toBe(101);
  });

  it("exact phrase and numeric match", () => {
    const [row] = computeFeatures(queryContext("Boil an egg in 9 minutes"), [
      { pid: 1, text: "To boil an egg in 9 minutes, start cold.", len: 6, dense: 0.5, bm25: 3, denseRank: 1, bm25Rank: 1 },
    ]);
    expect(row[FEATURE_NAMES.indexOf("exact_phrase")]).toBe(1);
    expect(row[FEATURE_NAMES.indexOf("num_match")]).toBe(1);
    expect(row[FEATURE_NAMES.indexOf("in_both")]).toBe(1);
    expect(row[FEATURE_NAMES.indexOf("rrf_score")]).toBeCloseTo(2 / 61, 12);
  });
});
