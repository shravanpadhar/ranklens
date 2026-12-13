import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { errorResponse, ipHash } from "@/lib/http";
import { llmConfigured } from "@/lib/llm/client";
import { getRanker } from "@/lib/ranking/ranker";
import { rateLimit } from "@/lib/ratelimit";
import { idfQueryVector, idfTable } from "@/lib/retrieval/idf";
import { IndexError, indexInfo, sparseSearch } from "@/lib/retrieval/pinecone";
import { tokenize } from "@/lib/retrieval/tokenizer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type IndexState = "up" | "quota" | "down" | "error" | "unchecked" | "not_configured";

export async function GET(req: Request) {
  const deep = new URL(req.url).searchParams.get("deep") === "1";
  const e = env();
  const { ranker, error: rankerError } = getRanker();
  const configured = Boolean(e.PINECONE_API_KEY && e.PINECONE_DENSE_HOST && e.PINECONE_SPARSE_HOST);

  let index: IndexState = configured ? "unchecked" : "not_configured";
  let vectors: { dense: number; sparse: number } | null = null;

  if (deep && configured) {
    const rl = await rateLimit("health", ipHash(req));
    if (!rl.ok) return errorResponse("RATE_LIMITED", "Too many health checks.", crypto.randomUUID(), rl.retryAfter);
    try {
      vectors = await indexInfo();
      // One real query keeps the free index counted as active.
      await sparseSearch(idfQueryVector(tokenize("capital australia")), 1);
      index = "up";
    } catch (err) {
      index = err instanceof IndexError ? (err.kind === "quota" ? "quota" : err.kind === "bad_request" || err.kind === "not_found" ? "error" : "down") : "error";
    }
  }

  // Shallow check: the function is up. Deep check: Pinecone answered a real query.
  const ok = deep ? index === "up" : true;
  return NextResponse.json(
    {
      ok,
      configured,
      index,
      vectors,
      embedding: { mode: e.EMBEDDING_MODE, model: e.PINECONE_EMBED_MODEL },
      idf: { ready: idfTable().ready, N: idfTable().N },
      llm: llmConfigured(),
      ranker: ranker ? { version: ranker.version, trees: ranker.trees.length } : { version: null, trees: 0, error: rankerError },
    },
    { status: deep && !ok ? 503 : 200, headers: { "cache-control": "no-store" } },
  );
}
