import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { rateLimit } from "@/lib/ratelimit";
import { getRanker } from "@/lib/ranking/ranker";
import { setRedisForTests } from "@/lib/redis";
import { DENSE, EMBED, jsonRequest, server, SPARSE, setBaseEnv } from "./helpers";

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
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const URL_ = "http://localhost/api/search";

async function call(body: unknown, url = URL_, headers?: Record<string, string>) {
  const { POST } = await import("@/app/api/search/route");
  const res = await POST(jsonRequest(url, body, headers));
  return { status: res.status, json: await res.json() };
}

describe("POST /api/search", () => {
  it("hybrid: fuses dense + BM25 with RRF and reports timings and counts", async () => {
    const { status, json } = await call({ q: "what is the capital of australia", mode: "hybrid" });
    expect(status).toBe(200);
    expect(json.results[0].pid).toBe(1); // in both lists
    expect(json.counts).toEqual({ dense: 3, sparse: 2, union: 4 });
    expect(json.results[0].scores.rrf).toBeCloseTo(1 / 62 + 1 / 61, 12);
    expect(json.timings.total_ms).toBeGreaterThanOrEqual(0);
    expect(json.timings.dense_ms).toBeDefined();
    expect(json.timings.sparse_ms).toBeDefined();
  });

  it("bm25 and dense modes return only their own list", async () => {
    const bm = await call({ q: "capital australia", mode: "bm25", k: 5 });
    expect(bm.json.results.map((r: { pid: number }) => r.pid)).toEqual([1, 3]);
    const de = await call({ q: "capital australia", mode: "dense" });
    expect(de.json.results.map((r: { pid: number }) => r.pid)).toEqual([2, 1, 4]);
  });

  it("hybrid_ltr ranks with LightGBM, or degrades to hybrid with a flag when no ranker is trained yet", async () => {
    const { status, json } = await call({ q: "capital australia" });
    expect(status).toBe(200);
    expect(json.mode).toBe("hybrid_ltr");
    expect(json.results.length).toBeGreaterThan(0);
    if (getRanker().ranker) {
      expect(json.degraded).toBeUndefined();
      expect(typeof json.results[0].scores.ltr).toBe("number");
      expect(json.results[0].features).toBeDefined();
      expect(json.timings.rescoring_ms).toBeDefined();
      expect(json.timings.features_ms + json.timings.rank_ms).toBeLessThan(15);
    } else {
      expect(json.degraded).toBe("ranker");
    }
  });

  it("rejects invalid bodies with 400 BAD_REQUEST", async () => {
    for (const body of [{}, { q: "" }, { q: "x".repeat(257) }, { q: "ok", mode: "nope" }, { q: "ok", k: 51 }, "not json"]) {
      const { status, json } = await call(body);
      expect(status).toBe(400);
      expect(json.error.code).toBe("BAD_REQUEST");
    }
  });

  it("maps Pinecone 503 to INDEX_UNAVAILABLE without leaking the upstream body", async () => {
    server.use(http.post(`${SPARSE}/query`, () => HttpResponse.text("internal secret detail", { status: 503 })));
    const { status, json } = await call({ q: "capital", mode: "hybrid" });
    expect(status).toBe(503);
    expect(json.error.code).toBe("INDEX_UNAVAILABLE");
    expect(JSON.stringify(json)).not.toContain("secret");
  });

  it("maps a missing index to 503 and an exhausted free quota (429) to 503 with a clear message", async () => {
    server.use(http.post(`${DENSE}/query`, () => HttpResponse.json({}, { status: 404 })));
    expect((await call({ q: "capital", mode: "dense" })).status).toBe(503);
    server.use(http.post(`${SPARSE}/query`, () => HttpResponse.json({}, { status: 429 })));
    const q = await call({ q: "capital", mode: "bm25" });
    expect(q.status).toBe(503);
    expect(q.json.error.message).toMatch(/quota/);
  });

  it("embedding failure degrades to keyword (BM25) results instead of failing", async () => {
    server.use(http.post(EMBED, () => HttpResponse.json({}, { status: 429 })));
    const { status, json } = await call({ q: "capital australia", mode: "hybrid_ltr" });
    expect(status).toBe(200);
    expect(json.degraded).toBe("dense");
    expect(json.results.map((r: { pid: number }) => r.pid)).toEqual([1, 3]);
  });

  it("embeds the query once and reports embed_ms", async () => {
    let embeds = 0;
    server.use(
      http.post(EMBED, () => {
        embeds++;
        return HttpResponse.json({ data: [{ values: new Array(1024).fill(0.01) }] });
      }),
    );
    const { json } = await call({ q: "capital australia", mode: "hybrid" });
    expect(embeds).toBe(1);
    expect(json.timings.embed_ms).toBeDefined();
  });

  it("returns 429 with retryAfter when rate limited", async () => {
    vi.mocked(rateLimit).mockResolvedValueOnce({ ok: false, retryAfter: 42 });
    const { POST } = await import("@/app/api/search/route");
    const res = await POST(jsonRequest(URL_, { q: "capital" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("42");
    expect((await res.json()).error.retryAfter).toBe(42);
  });

  it("a valid x-eval-token bypasses the rate limit", async () => {
    vi.mocked(rateLimit).mockClear();
    const { status } = await call({ q: "capital", mode: "bm25" }, URL_, { "x-eval-token": "eval-secret" });
    expect(status).toBe(200);
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it("simulate=503|429|empty works outside production only", async () => {
    expect((await call({ q: "x1" }, `${URL_}?simulate=503`)).status).toBe(503);
    expect((await call({ q: "x1" }, `${URL_}?simulate=429`)).status).toBe(429);
    expect((await call({ q: "x1" }, `${URL_}?simulate=empty`)).json.results).toEqual([]);
    setBaseEnv({ VERCEL_ENV: "production" });
    resetEnvCache();
    expect((await call({ q: "capital", mode: "bm25" }, `${URL_}?simulate=503`)).status).toBe(200);
  });
});
