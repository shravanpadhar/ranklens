import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { FEATURE_NAMES } from "@/lib/ranking/features";
import { rateLimit, takeExplainQuota } from "@/lib/ratelimit";
import { setRedisForTests } from "@/lib/redis";
import { jsonRequest, server, setBaseEnv } from "./helpers";

vi.mock("@/lib/ratelimit", () => ({
  rateLimit: vi.fn(async () => ({ ok: true, retryAfter: 0 })),
  takeExplainQuota: vi.fn(async () => true),
}));

// In-memory stand-in for Upstash so caching is exercised.
const store = new Map<string, unknown>();
const fakeRedis = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => void store.set(k, v),
};

const GROQ = "https://api.groq.com/openai/v1/chat/completions";
let groqCalls = 0;

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
beforeEach(() => {
  setBaseEnv({ GROQ_API_KEY: "g" });
  resetEnvCache();
  store.clear();
  groqCalls = 0;
  setRedisForTests(fakeRedis as never);
  vi.spyOn(console, "info").mockImplementation(() => {});
  server.use(
    http.post(GROQ, () => {
      groqCalls++;
      return HttpResponse.json({ choices: [{ message: { content: "It matches the meaning of the query." } }] });
    }),
  );
});

const features = Object.fromEntries(FEATURE_NAMES.map((n) => [n, 0])) as Record<string, number>;
Object.assign(features, { dense_score: 0.8, term_overlap: 1, in_both: 1 });
const body = { q: "capital of australia", pid: 1, rank: 1, delta: 2, features };

async function call(b: unknown) {
  const { POST } = await import("@/app/api/explain/route");
  const res = await POST(jsonRequest("http://localhost/api/explain", b));
  return { status: res.status, json: await res.json(), headers: res.headers };
}

describe("POST /api/explain", () => {
  it("explains via Groq, then serves the identical request from cache", async () => {
    const a = await call(body);
    expect(a.status).toBe(200);
    expect(a.json).toMatchObject({ provider: "groq", cached: false });
    const b = await call(body);
    expect(b.json.cached).toBe(true);
    expect(groqCalls).toBe(1);
  });

  it("6th click in a minute → 429 with retryAfter (countdown in the UI)", async () => {
    vi.mocked(rateLimit).mockResolvedValueOnce({ ok: false, retryAfter: 37 });
    const r = await call(body);
    expect(r.status).toBe(429);
    expect(r.json.error.retryAfter).toBe(37);
  });

  it("global daily quota exhausted → template fallback, no LLM call", async () => {
    vi.mocked(takeExplainQuota).mockResolvedValueOnce(false);
    const r = await call(body);
    expect(r.json).toMatchObject({ provider: "fallback", quotaExhausted: true });
    expect(groqCalls).toBe(0);
  });

  it("validates pid, features and query", async () => {
    for (const b of [
      { ...body, pid: -1 },
      { ...body, pid: "1" },
      { ...body, features: { ...features, evil: 1 } },
      { ...body, features: { dense_score: 1 } },
      { ...body, features: { ...features, d_len: Infinity } },
      { ...body, q: "" },
    ]) {
      expect((await call(b)).status).toBe(400);
    }
  });

  it("unknown pid → 400 (passage text is always fetched server-side)", async () => {
    expect((await call({ ...body, pid: 999 })).status).toBe(400);
  });

  it("LLM down → template fallback, never an error", async () => {
    server.use(http.post(GROQ, () => new HttpResponse(null, { status: 503 })));
    const r = await call(body);
    expect(r.status).toBe(200);
    expect(r.json.provider).toBe("fallback");
    expect(r.json.explanation).toMatch(/^Ranked #1/);
  });
});
