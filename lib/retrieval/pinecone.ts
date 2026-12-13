import "server-only";
import { env, requireEnv } from "@/lib/env";
import type { SparseVector } from "./sparse";

// Typed fetch wrapper around the Pinecone REST API (no SDK): 5 s timeout, one retry on 5xx / network errors.
// Two serverless indexes on AWS us-east-1 (same region as Vercel iad1):
//   dense  (1024-d cosine, multilingual-e5-large)   metadata {pid, text, len}
//   sparse (dotproduct, BM25 doc weights)          metadata {pid, text, len}
// Query embeddings come from Pinecone Inference (hosted model), so no model runs on Vercel.

export const API_VERSION = "2025-04";
const CONTROL = "https://api.pinecone.io";
const TIMEOUT_MS = 5000;

export class IndexError extends Error {
  constructor(
    message: string,
    public readonly kind: "unavailable" | "timeout" | "not_found" | "bad_request" | "quota",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "IndexError";
  }
}

export interface IndexMatch {
  id: number;
  score: number;
  payload?: { pid?: number; text?: string; len?: number };
}

const host = (h: string) => (h.startsWith("http") ? h : `https://${h}`).replace(/\/+$/, "");

async function call<T>(url: string, method: "GET" | "POST", body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
  const { PINECONE_API_KEY } = requireEnv("PINECONE_API_KEY");
  let lastErr: IndexError | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          "Api-Key": PINECONE_API_KEY,
          "content-type": "application/json",
          "X-Pinecone-API-Version": API_VERSION,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (e) {
      const isTimeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
      lastErr = new IndexError(isTimeout ? "Pinecone timed out" : "Pinecone unreachable", isTimeout ? "timeout" : "unavailable");
      if (isTimeout) break;
      continue;
    }
    if (res.ok) return (await res.json()) as T;
    if (res.status === 404) throw new IndexError("Index not found", "not_found", 404);
    // Starter plan blocks at its monthly quota with 429 instead of billing.
    if (res.status === 429) throw new IndexError("Pinecone free quota or rate limit reached", "quota", 429);
    if (res.status >= 500) {
      lastErr = new IndexError(`Pinecone ${res.status}`, "unavailable", res.status);
      continue;
    }
    // 4xx: our bug or a bad key. Never forward the upstream body to the client.
    console.error("[ranklens] pinecone 4xx", res.status, (await res.text()).slice(0, 300));
    throw new IndexError(`Pinecone rejected the request (${res.status})`, res.status === 401 || res.status === 403 ? "unavailable" : "bad_request", res.status);
  }
  throw lastErr ?? new IndexError("Pinecone unavailable", "unavailable");
}

interface QueryResponse {
  matches?: { id: string; score: number; metadata?: { pid?: number; text?: string; len?: number } }[];
}

const toMatches = (r: QueryResponse): IndexMatch[] =>
  (r.matches ?? []).map((m) => ({ id: Number(m.id), score: m.score, payload: m.metadata }));

/** Query embedding via Pinecone Inference (multilingual-e5-large, input_type "query"). */
export async function embedQuery(q: string): Promise<number[]> {
  const r = await call<{ data?: { values?: number[] }[] }>(`${CONTROL}/embed`, "POST", {
    model: env().PINECONE_EMBED_MODEL,
    parameters: { input_type: "query", truncate: "END" },
    inputs: [{ text: q }],
  });
  const v = r.data?.[0]?.values;
  if (!v?.length) throw new IndexError("Empty embedding", "unavailable");
  return v;
}

const denseUrl = () => host(requireEnv("PINECONE_DENSE_HOST").PINECONE_DENSE_HOST);
const sparseUrl = () => host(requireEnv("PINECONE_SPARSE_HOST").PINECONE_SPARSE_HOST);
const META = true;

/** Batch #1, dense half: top-k by cosine. */
export async function denseSearch(vector: number[], limit = 100): Promise<IndexMatch[]> {
  return toMatches(await call<QueryResponse>(`${denseUrl()}/query`, "POST", { vector, topK: limit, includeMetadata: META, includeValues: false }));
}

/** Batch #1, sparse half: top-k BM25 (IDF is inside the query vector). */
export async function sparseSearch(vec: SparseVector, limit = 100): Promise<IndexMatch[]> {
  if (vec.indices.length === 0) return [];
  return toMatches(
    await call<QueryResponse>(`${sparseUrl()}/query`, "POST", { sparseVector: vec, topK: limit, includeMetadata: META, includeValues: false }),
  );
}

/** Batch #2: dense + sparse scores for every pid in the union (metadata `$in` filter). */
export async function rescoreByIds(
  vector: number[] | null,
  vec: SparseVector,
  ids: number[],
): Promise<{ dense: Map<number, number>; sparse: Map<number, number> }> {
  const filter = { pid: { $in: ids } };
  const [d, s] = await Promise.all([
    vector
      ? call<QueryResponse>(`${denseUrl()}/query`, "POST", { vector, topK: ids.length, filter, includeMetadata: false, includeValues: false })
      : Promise.resolve<QueryResponse>({}),
    vec.indices.length
      ? call<QueryResponse>(`${sparseUrl()}/query`, "POST", { sparseVector: vec, topK: ids.length, filter, includeMetadata: false, includeValues: false })
      : Promise.resolve<QueryResponse>({}),
  ]);
  const toMap = (r: QueryResponse) => new Map((r.matches ?? []).map((m) => [Number(m.id), m.score]));
  return { dense: toMap(d), sparse: toMap(s) };
}

/** Passage payloads by pid (used by /api/explain: never trust client-sent text). */
export async function getPassages(pids: number[]): Promise<Map<number, { text: string; len: number }>> {
  const qs = pids.map((p) => `ids=${encodeURIComponent(String(p))}`).join("&");
  const r = await call<{ vectors?: Record<string, { metadata?: { text?: string; len?: number } }> }>(`${denseUrl()}/vectors/fetch?${qs}`, "GET");
  const out = new Map<number, { text: string; len: number }>();
  for (const [id, v] of Object.entries(r.vectors ?? {})) out.set(Number(id), { text: v.metadata?.text ?? "", len: v.metadata?.len ?? 0 });
  return out;
}

export async function indexInfo(): Promise<{ dense: number; sparse: number }> {
  const [d, s] = await Promise.all([
    call<{ totalVectorCount?: number }>(`${denseUrl()}/describe_index_stats`, "POST", {}),
    call<{ totalVectorCount?: number }>(`${sparseUrl()}/describe_index_stats`, "POST", {}),
  ]);
  return { dense: d.totalVectorCount ?? 0, sparse: s.totalVectorCount ?? 0 };
}
