// Shapes shared by the API routes and the UI.

export const MODES = ["bm25", "dense", "hybrid", "hybrid_ltr"] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABELS: Record<Mode, string> = {
  bm25: "BM25",
  dense: "Dense",
  hybrid: "Hybrid (RRF)",
  hybrid_ltr: "Hybrid + LTR",
};

export interface SearchResult {
  rank: number;
  pid: number;
  text: string;
  scores: { dense: number | null; bm25: number | null; rrf: number | null; ltr: number | null };
  ranks: { dense: number | null; bm25: number | null; hybrid: number | null };
  /** positions moved vs. hybrid retrieval (positive = moved up); null when not comparable */
  delta: number | null;
  contributions?: { feature: string; value: number }[];
  /** full feature vector (hybrid_ltr only), used by /api/explain */
  features?: Record<string, number>;
}

export interface SearchTimings {
  embed_ms?: number;
  dense_ms?: number;
  sparse_ms?: number;
  fusion_ms?: number;
  rescoring_ms?: number;
  features_ms?: number;
  rank_ms?: number;
  total_ms: number;
}

export interface SearchResponse {
  query: string;
  mode: Mode;
  results: SearchResult[];
  timings: SearchTimings;
  counts: { dense: number; sparse: number; union: number };
  modelVersion: string;
  cached: boolean;
  degraded?: "ranker" | "dense";
  requestId: string;
}

export type ErrorCode = "BAD_REQUEST" | "RATE_LIMITED" | "INDEX_UNAVAILABLE" | "UPSTREAM_TIMEOUT" | "INTERNAL";

export interface ApiError {
  error: { code: ErrorCode; message: string; retryAfter?: number; requestId?: string };
}

export interface ExplainResponse {
  explanation: string;
  provider: "groq" | "gemini" | "fallback";
  cached: boolean;
  quotaExhausted?: boolean;
}
