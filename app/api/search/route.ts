import { NextResponse } from "next/server";
import { isProduction, MissingEnvError } from "@/lib/env";
import { cacheGet, cacheSet } from "@/lib/cache";
import { errorResponse, hasValidEvalToken, ipHash, readJson, sha256 } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { IndexError } from "@/lib/retrieval/pinecone";
import { modelVersion, runSearch } from "@/lib/search";
import type { SearchResponse } from "@/lib/types";
import { searchSchema, zodMessage } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const WAKING = "The search index is waking up or busy (free tier). Try again in a minute.";

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();

  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return errorResponse("BAD_REQUEST", "Body must be JSON.", requestId);
  }
  const parsed = searchSchema.safeParse(body);
  if (!parsed.success) return errorResponse("BAD_REQUEST", zodMessage(parsed.error), requestId);
  const { q, mode, k } = parsed.data;

  const evalBypass = hasValidEvalToken(req);
  if (!evalBypass) {
    const rl = await rateLimit("search", ipHash(req));
    if (!rl.ok) return errorResponse("RATE_LIMITED", "Too many searches. Please wait a moment.", requestId, rl.retryAfter);
  }

  // Preview-only state simulation for the UI (?simulate=503|429|empty).
  const simulate = new URL(req.url).searchParams.get("simulate");
  if (simulate && !isProduction()) {
    if (simulate === "503") return errorResponse("INDEX_UNAVAILABLE", WAKING, requestId);
    if (simulate === "429") return errorResponse("RATE_LIMITED", "Too many searches. Please wait a moment.", requestId, 15);
    if (simulate === "empty") {
      const empty: SearchResponse = {
        query: q, mode, results: [], timings: { total_ms: 0 }, counts: { dense: 0, sparse: 0, union: 0 },
        modelVersion: modelVersion(), cached: false, requestId,
      };
      return NextResponse.json(empty);
    }
  }

  const key = `cache:search:${sha256([q.toLowerCase().replace(/\s+/g, " "), mode, k, modelVersion()].join("|"))}`;
  if (!evalBypass) {
    const hit = await cacheGet<SearchResponse>(key);
    if (hit) return NextResponse.json({ ...hit, cached: true, requestId }, { headers: { "x-request-id": requestId } });
  }

  try {
    const res = await runSearch(q, mode, k, requestId);
    if (!res.degraded) await cacheSet(key, res, 3600);
    return NextResponse.json(res, { headers: { "x-request-id": requestId, "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof IndexError) {
      console.error(JSON.stringify({ at: "search", requestId, index: e.kind, status: e.status }));
      if (e.kind === "timeout") return errorResponse("UPSTREAM_TIMEOUT", WAKING, requestId);
      if (e.kind === "quota") return errorResponse("INDEX_UNAVAILABLE", "The free search quota is used up for now. Please try again later.", requestId);
      if (e.kind === "bad_request") return errorResponse("INTERNAL", "Search failed. Please retry.", requestId);
      return errorResponse("INDEX_UNAVAILABLE", WAKING, requestId);
    }
    if (e instanceof MissingEnvError) {
      console.error(e.message);
      return errorResponse("INDEX_UNAVAILABLE", "The search index is not configured yet.", requestId);
    }
    console.error(JSON.stringify({ at: "search", requestId, error: (e as Error).message }));
    return errorResponse("INTERNAL", "Something went wrong. Please retry.", requestId);
  }
}
