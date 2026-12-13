import { describe, expect, it } from "vitest";
import { highlight } from "@/lib/highlight";

describe("highlight", () => {
  it("marks query terms (case-insensitive) and keeps the original text", () => {
    const segs = highlight("Canberra is the CAPITAL of Australia.", "capital of australia");
    expect(segs.map((s) => s.text).join("")).toBe("Canberra is the CAPITAL of Australia.");
    expect(segs.filter((s) => s.match).map((s) => s.text)).toEqual(["CAPITAL", "Australia"]);
  });

  it("does not mark stopwords", () => {
    expect(highlight("the of and", "the of").every((s) => !s.match)).toBe(true);
  });

  it("is XSS-safe: markup stays plain text in a segment", () => {
    const evil = '<img src=x onerror="alert(1)"> capital';
    const segs = highlight(evil, "capital");
    expect(segs.map((s) => s.text).join("")).toBe(evil);
    expect(segs.find((s) => s.match)?.text).toBe("capital");
  });

  it("handles empty input", () => {
    expect(highlight("", "q")).toEqual([]);
    expect(highlight("abc", "")).toEqual([{ text: "abc", match: false }]);
  });
});
