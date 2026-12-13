import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import mini from "../fixtures/mini_model.json";
import spec from "@/data/feature_spec.json";
import { getRanker, Ranker, type LgbModel } from "@/lib/ranking/ranker";
import { topContributions } from "@/lib/ranking/attribution";

const model = new Ranker(mini as unknown as LgbModel, ["f0", "f1", "f2"]);

describe("LightGBM tree walker (hand-built model)", () => {
  it("sums leaf values along the decision paths", () => {
    // f0=0.2 → left (-0.2); f1=1 ≤ 3 → 0.05; + 0.01
    expect(model.predict([0.2, 1, 0])).toBeCloseTo(-0.2 + 0.05 + 0.01, 12);
    // f0=0.9 → right; f2=2 > 1 → 0.6; f1=4 → -0.07
    expect(model.predict([0.9, 4, 2])).toBeCloseTo(0.6 - 0.07 + 0.01, 12);
  });

  it("threshold comparison is <= (equal goes left)", () => {
    expect(model.predict([0.5, 3, 0])).toBeCloseTo(-0.2 + 0.05 + 0.01, 12);
  });

  it("honors missing_type and default_left", () => {
    // tree 1, missing_type Zero, default_left=false: f2 = 0 → right (0.6)
    expect(model.predict([0.9, 1, 0])).toBeCloseTo(0.6 + 0.05 + 0.01, 12);
    // tree 2, missing_type NaN, default_left=true: f1 = NaN → left (0.05)
    expect(model.predict([0.9, NaN, 2])).toBeCloseTo(0.6 + 0.05 + 0.01, 12);
    // missing_type None: NaN treated as 0 → 0 <= 0.5 → left
    expect(model.predict([NaN, 1, 0])).toBeCloseTo(-0.2 + 0.05 + 0.01, 12);
  });

  it("attribution: base + Σ contributions = prediction", () => {
    for (const x of [
      [0.2, 1, 0],
      [0.9, 4, 2],
      [0.9, NaN, 0.5],
    ]) {
      const { base, values } = model.contributions(x);
      expect(base + values.reduce((a, b) => a + b, 0)).toBeCloseTo(model.predict(x), 12);
    }
    const top = topContributions(model, [0.9, 4, 2]);
    // f2: 0.6 − 0.3 = +0.3, f0: 0.3 − 0.1 = +0.2, f1: −0.07 − 0 = −0.07
    expect(top.map((t) => t.feature)).toEqual(["f2", "f0", "f1"]);
  });

  it("rejects mismatched feature names and placeholders", () => {
    expect(() => new Ranker(mini as unknown as LgbModel, ["a", "b", "c"])).toThrow(/feature_names/);
    expect(() => new Ranker({ placeholder: true, feature_names: [], tree_info: [] }, [])).toThrow(/placeholder/);
  });
});

const casesPath = path.resolve(__dirname, "../../data/fixtures/ranker_cases.json");
const hasCases = existsSync(casesPath);

describe.skipIf(!hasCases)("parity with LightGBM booster.predict (data/fixtures/ranker_cases.json)", () => {
  it("every prediction within 1e-5 and attributions sum to the prediction", () => {
    const { ranker, error } = getRanker();
    expect(error).toBeNull();
    const data = JSON.parse(readFileSync(casesPath, "utf8")) as { cases: { x: number[]; y: number }[] };
    expect(data.cases.length).toBeGreaterThan(0);
    for (const c of data.cases) {
      expect(c.x.length).toBe(spec.feature_names.length);
      expect(Math.abs(ranker!.predict(c.x) - c.y)).toBeLessThan(1e-5);
      const { base, values } = ranker!.contributions(c.x);
      expect(Math.abs(base + values.reduce((a, b) => a + b, 0) - c.y)).toBeLessThan(1e-5);
    }
  });
});
