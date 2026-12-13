import { describe, expect, it } from "vitest";
import fixture from "@/data/fixtures/tokenizer_cases.json";
import { docVector, queryVector } from "@/lib/retrieval/sparse";
import { tokenize } from "@/lib/retrieval/tokenizer";

describe("sparse vectors", () => {
  it("query vector has 1.0 per unique token, sorted indices", () => {
    const v = queryVector(["egg", "boil", "egg"]);
    expect(v.values).toEqual([1, 1]);
    expect([...v.indices].sort((a, b) => a - b)).toEqual(v.indices);
  });

  it("doc vector follows the BM25 tf saturation formula", () => {
    const v = docVector(["egg", "egg", "boil"], 3);
    // dl = avgdl → norm = k1 = 1.2
    const eggVal = (2 * 2.2) / (2 + 1.2);
    const boilVal = (1 * 2.2) / (1 + 1.2);
    expect([...v.values].sort()).toEqual([boilVal, eggVal].sort());
  });

  it("matches Python query and doc vectors for every fixture", () => {
    for (const c of fixture.cases) {
      const toks = tokenize(c.text);
      expect(queryVector(toks)).toEqual(c.query_vector);
      const d = docVector(toks, fixture.avgdl);
      expect(d.indices).toEqual(c.doc_vector.indices);
      d.values.forEach((v, i) => expect(v).toBeCloseTo(c.doc_vector.values[i], 12));
    }
  });
});
