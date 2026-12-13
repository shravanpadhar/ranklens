import { describe, expect, it } from "vitest";
import { idfQueryVector, IdfTable, idfValue } from "@/lib/retrieval/idf";
import { queryVector } from "@/lib/retrieval/sparse";
import { tokenIndex } from "@/lib/retrieval/tokenizer";

describe("IDF query weights", () => {
  it("uses the BM25 (Lucene/Qdrant) IDF formula", () => {
    expect(idfValue(100, 1)).toBeCloseTo(Math.log(1 + 99.5 / 1.5), 12);
    expect(idfValue(100, 100)).toBeCloseTo(Math.log(1 + 0.5 / 100.5), 12);
  });

  it("rare terms weigh more than common terms; unknown terms get df = 1", () => {
    const t = new IdfTable({ N: 1000, indices: [tokenIndex("capital")], df: [400] });
    const v = idfQueryVector(["capital", "canberra"], t);
    const w = Object.fromEntries(v.indices.map((i, k) => [i, v.values[k]]));
    expect(w[tokenIndex("canberra")]).toBeCloseTo(idfValue(1000, 1), 12);
    expect(w[tokenIndex("capital")]).toBeCloseTo(idfValue(1000, 400), 12);
    expect(w[tokenIndex("canberra")]).toBeGreaterThan(w[tokenIndex("capital")]);
  });

  it("placeholder table (N = 0) falls back to weight 1.0, same as queryVector", () => {
    const t = new IdfTable({ N: 0, indices: [], df: [] });
    expect(idfQueryVector(["egg", "boil", "egg"], t)).toEqual(queryVector(["egg", "boil", "egg"]));
  });
});
