import { describe, expect, it } from "vitest";
import { averagePrecision, mean, mrrAtK, ndcgAtK, percentile, recallAtK } from "@/lib/metrics";

const rel = new Set([3, 7]);
const ranked = [1, 3, 5, 7, 9];

describe("IR metrics (known answers, same as python/tests)", () => {
  it("MRR@10", () => {
    expect(mrrAtK(ranked, rel)).toBe(0.5);
    expect(mrrAtK([9, 9, 9], rel)).toBe(0);
    expect(mrrAtK(ranked, rel, 1)).toBe(0);
  });
  it("Recall@k", () => {
    expect(recallAtK(ranked, rel, 2)).toBe(0.5);
    expect(recallAtK(ranked, rel, 5)).toBe(1);
    expect(recallAtK(ranked, new Set(), 5)).toBe(0);
  });
  it("nDCG@10", () => {
    const exp = (1 / Math.log2(3) + 1 / Math.log2(5)) / (1 + 1 / Math.log2(3));
    expect(ndcgAtK(ranked, rel)).toBeCloseTo(exp, 12);
    expect(ndcgAtK([3, 7], rel)).toBe(1);
  });
  it("MAP", () => {
    expect(averagePrecision(ranked, rel)).toBeCloseTo(0.5, 12);
  });
  it("mean and percentile", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
  });
});
