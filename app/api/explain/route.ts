import { NextResponse } from "next/server";
import { cacheGet, cacheSet } from "@/lib/cache";
import { errorResponse, ipHash, readJson, sha256 } from "@/lib/http";
import { explainWithLlm } from "@/lib/llm/client";
import { explainUserPrompt, templateExplanation } from "@/lib/llm/prompts";
import { FEATURE_NAMES } from "@/lib/ranking/features";
import { getRanker } from "@/lib/ranking/ranker";
import { topContributions } from "@/lib/ranking/attribution";
import { rateLimit, takeExplainQuota } from "@/lib/ratelimit";
import { getPassages } from "@/lib/retrieval/pinecone";
import { modelVersion } from "@/lib/search";
import type { ExplainResponse } from "@/lib/types";
import { explainSchema, zodMessage } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return errorResponse("BAD_REQUEST", "Body must be JSON.", requestId);
  }
  const parsed = explainSchema.safeParse(body);
  if (!parsed.success) return errorResponse("BAD_REQUEST", zodMessage(parsed.error), requestId);
  const { q, pid, features, rank, delta } = parsed.data;

  const rl = await rateLimit("explain", ipHash(req));
  if (!rl.ok) return errorResponse("RATE_LIMITED", "Explanations are limited to 5 per minute.", requestId, rl.retryAfter);

  // Contributions are recomputed on the server from the feature vector (never taken from the client).
  const { ranker } = getRanker();
  const x = FEATURE_NAMES.map((n) => features[n] ?? 0);
  const contributions = ranker ? topContributions(ranker, x, 5) : [];

  // The feature fingerprint is part of the key so a crafted request can't poison other users' cache.
  const fp = sha256(x.map((v) => v.toFixed(6)).join(",")).slice(0, 16);
  const key = `cache:explain:${sha256([q.toLowerCase(), pid, rank, delta, modelVersion(), fp].join("|"))}`;
  const hit = await cacheGet<ExplainResponse>(key);
  if (hit) return NextResponse.json({ ...hit, cached: true });

  const fallback = (quotaExhausted = false): ExplainResponse => ({
    explanation: templateExplanation({ rank, delta, contributions }),
    provider: "fallback",
    cached: false,
    ...(quotaExhausted ? { quotaExhausted } : {}),
  });

  if (!(await takeExplainQuota())) return NextResponse.json(fallback(true));

  let text = "";
  try {
    text = (await getPassages([pid])).get(pid)?.text ?? "";
  } catch {
    return NextResponse.json(fallback());
  }
  if (!text) return errorResponse("BAD_REQUEST", "Unknown passage id.", requestId);

  const llm = await explainWithLlm(explainUserPrompt({ q, rank, delta, text, contributions, features }));
  if (!llm) return NextResponse.json(fallback());

  const out: ExplainResponse = { explanation: llm.text, provider: llm.provider, cached: false };
  await cacheSet(key, out, 7 * 24 * 3600);
  return NextResponse.json(out);
}
