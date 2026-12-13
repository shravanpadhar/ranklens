// Exercises the full hybrid_ltr path (batch #1 → union → batch #2 → features → LightGBM) with a tiny
// hand-built 15-feature model, so it runs before the real ranker.json exists.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { FEATURE_NAMES } from "@/lib/ranking/features";
import { Ranker, type LgbModel } from "@/lib/ranking/ranker";
import { setRedisForTests } from "@/lib/redis";
import { jsonRequest, server, setBaseEnv } from "./helpers";

const TERM_OVERLAP = FEATURE_NAMES.indexOf("term_overlap");
const NUM_MATCH = FEATURE_NAMES.indexOf("num_match");

const model: LgbModel = {
  version: "test-ltr",
  feature_names: [...FEATURE_NAMES],
  tree_info: [
    {
      tree_structure: {
        split_feature: NUM_MATCH, threshold: 0.5, decision_type: "<=", default_left: true, missing_type: "None", internal_value: 0,
        left_child: { leaf_value: -0.5 },
        right_child: { leaf_value: 1.0 },
      },
    },
    {
      tree_structure: {
        split_feature: TERM_OVERLAP, threshold: 0.4, decision_type: "<=", default_left: true, missing_type: "None", internal_value: 0,
        left_child: { leaf_value: -0.1 },
        right_child: { leaf_value: 0.2 },
      },
    },
  ],
};
const testRanker = new Ranker(model, FEATURE_NAMES);

vi.mock("@/lib/ranking/ranker", async (orig) => {
  const real = await orig<typeof import("@/lib/ranking/ranker")>();
  return { ...real, getRanker: () => ({ ranker: testRanker, error: null }) };
});
vi.mock("@/lib/ratelimit", () => ({
  rateLimit: vi.fn(async () => ({ ok: true, retryAfter: 0 })),
  takeExplainQuota: vi.fn(async () => true),
}));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
beforeEach(() => {
  setBaseEnv();
  resetEnvCache();
  setRedisForTests(undefined);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("POST /api/search mode hybrid_ltr", () => {
  it("re-ranks the union with the model and reports rank deltas and contributions", async () => {
    const { POST } = await import("@/app/api/search/route");
    const res = await POST(jsonRequest("http://localhost/api/search", { q: "australia capital chosen 1908", k: 4 }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.degraded).toBeUndefined();
    expect(json.modelVersion).toBe("test-ltr");
    // pid 3 is the only passage containing "1908" → num_match → moves to #1
    expect(json.results[0].pid).toBe(3);
    expect(json.results[0].ranks.hybrid).toBeGreaterThan(1);
    expect(json.results[0].delta).toBe(json.results[0].ranks.hybrid - 1);
    expect(json.results[0].contributions[0].feature).toBe("num_match");
    expect(json.results[0].features.num_match).toBe(1);
    expect(json.counts.union).toBe(4);
    expect(json.timings.features_ms + json.timings.rank_ms).toBeLessThan(15);
  });
});
