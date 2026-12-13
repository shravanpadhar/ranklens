// Types for data/metrics.json (written by notebooks 05 and 06).
import raw from "@/data/metrics.json";

export interface MethodRow {
  id: string;
  label: string;
  recall_10: number;
  recall_100: number;
  mrr_10: number;
  ndcg_10: number;
  map?: number;
  note?: string;
}
export interface AnnRow {
  index: string;
  params: string;
  recall_at_10: number;
  qps: number;
  memory_mb: number;
  build_s: number;
}
export interface LiveRow {
  mode: string;
  queries: number;
  errors: number;
  mrr_10: number;
  ndcg_10: number;
  recall_10: number;
  server_p50_ms: number | null;
  server_p95_ms: number | null;
  client_p50_ms: number;
  client_p95_ms: number;
}
export interface MetricsFile {
  status: "pending" | "ready";
  generated_at: string | null;
  model_version: string | null;
  dataset: {
    source: string;
    corpus_size: number;
    queries: Record<string, number>;
    avg_passage_tokens: number | null;
    avg_passage_chars: number | null;
    rel_per_query: number | null;
  };
  methods: MethodRow[];
  candidates: Partial<{ dense_recall_at_100: number; bm25_recall_at_100: number; union_recall: number; avg_union_size: number }>;
  ann: { n_corpus: number; n_queries: number; dim: number; threads: number; rows: AnnRow[] } | null;
  ann_production: { recall_at_10: number; inference_cosine_min: number | null; inference_parity_ok: boolean } | null;
  ablations: { name: string; ndcg_10: number; mrr_10: number }[];
  feature_importance: { feature: string; gain: number }[];
  ranker: { best_iteration: number; num_trees: number; num_leaves: number } | null;
  latency: { offline: { stage: string; ms: number; where: string }[] };
  live: { generated_at: string; queries: number; k: number; note: string; modes: LiveRow[] } | null;
}

export const metricsData = raw as unknown as MetricsFile;
