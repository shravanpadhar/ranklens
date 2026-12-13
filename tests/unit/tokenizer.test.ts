import { describe, expect, it } from "vitest";
import fixture from "@/data/fixtures/tokenizer_cases.json";
import { fnv1a32, normalizeText, tokenIndex, tokenize } from "@/lib/retrieval/tokenizer";

describe("fnv1a32", () => {
  it("matches the reference FNV-1a values", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });
  it("is always an unsigned 32-bit int", () => {
    for (const s of ["x", "hello", "über", "🚀"]) {
      const h = fnv1a32(s);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
    }
  });
});

describe("tokenize", () => {
  it("drops stopwords and single letters, keeps single digits", () => {
    expect(tokenize("What is the capital of Australia?")).toEqual(["capital", "australia"]);
    expect(tokenize("a b c 1 2 3")).toEqual(["1", "2", "3"]);
    expect(tokenize("")).toEqual([]);
  });

  it(`matches Python for all ${fixture.cases.length} fixture cases`, () => {
    expect(fixture.cases.length).toBeGreaterThanOrEqual(25);
    for (const c of fixture.cases) {
      expect(normalizeText(c.text), c.text).toBe(c.normalized);
      const toks = tokenize(c.text);
      expect(toks, c.text).toEqual(c.tokens);
      expect(toks.map(tokenIndex)).toEqual(c.indices);
    }
  });
});
