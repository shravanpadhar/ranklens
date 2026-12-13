import { describe, expect, it } from "vitest";
import { searchSchema } from "@/lib/validation";

describe("searchSchema", () => {
  it("applies defaults and trims", () => {
    expect(searchSchema.parse({ q: "  hello  " })).toEqual({ q: "hello", mode: "hybrid_ltr", k: 10 });
  });
  it("rejects bad input", () => {
    for (const b of [{ q: "   " }, { q: "a".repeat(257) }, { q: "a", k: 0 }, { q: "a", k: 1.5 }, { q: "a", mode: "x" }, { q: 5 }]) {
      expect(searchSchema.safeParse(b).success).toBe(false);
    }
  });
  it("accepts exactly 256 chars", () => {
    expect(searchSchema.safeParse({ q: "a".repeat(256) }).success).toBe(true);
  });
});
