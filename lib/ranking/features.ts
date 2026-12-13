// Ranker features. MUST match python/ranklens/features.py exactly (checked by data/fixtures/feature_cases.json).
// Order is fixed and versioned in data/feature_spec.json.
import { normalizeText, tokenize } from "@/lib/retrieval/tokenizer";
import { RRF_K } from "@/lib/retrieval/fusion";

export const FEATURE_NAMES = [
  "dense_score",
  "bm25_score",
  "dense_rank",
  "bm25_rank",
  "rrf_score",
  "in_both",
  "dense_gap",
  "bm25_norm",
  "q_len",
  "d_len",
  "term_overlap",
  "bigram_overlap",
  "exact_phrase",
  "num_match",
  "first_pos",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];
export const FEATURE_VERSION = "v1";
export const ABSENT_RANK = 101;

export interface CandidateInput {
  pid: number;
  text: string;
  /** payload `len` (token count from the shared tokenizer) */
  len: number;
  /** cosine from batch #2 (null if the index returned none) */
  dense: number | null;
  /** sparse score from batch #2 (null = no term overlap) */
  bm25: number | null;
  /** 1-based rank in batch #1 dense top-100, null if absent */
  denseRank: number | null;
  /** 1-based rank in batch #1 sparse top-100, null if absent */
  bm25Rank: number | null;
}

export interface QueryContext {
  tokens: string[];
  normalized: string;
}

export function queryContext(q: string): QueryContext {
  return { tokens: tokenize(q), normalized: normalizeText(q) };
}

function bigrams(tokens: readonly string[]): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i + 1 < tokens.length; i++) s.add(`${tokens[i]} ${tokens[i + 1]}`);
  return s;
}

const hasDigit = (t: string) => /[0-9]/.test(t);

/** Feature vectors for all candidates of one query, in FEATURE_NAMES order. */
export function computeFeatures(ctx: QueryContext, cands: readonly CandidateInput[]): number[][] {
  // Max over the union. Dense cosine can be negative, so it starts from -Infinity.
  let maxDense = -Infinity;
  let maxBm25 = 0;
  for (const c of cands) {
    const d = c.dense ?? 0;
    const b = c.bm25 ?? 0;
    if (d > maxDense) maxDense = d;
    if (b > maxBm25) maxBm25 = b;
  }

  const qTokens = ctx.tokens;
  const qUnique = new Set(qTokens);
  const qBigrams = bigrams(qTokens);
  const qNumeric = [...qUnique].filter(hasDigit);
  const qNorm = ctx.normalized;

  return cands.map((c) => {
    const dense = c.dense ?? 0;
    const bm25 = c.bm25 ?? 0;
    const dRank = c.denseRank ?? ABSENT_RANK;
    const sRank = c.bm25Rank ?? ABSENT_RANK;
    let rrf = 0;
    if (c.denseRank !== null) rrf += 1 / (RRF_K + c.denseRank);
    if (c.bm25Rank !== null) rrf += 1 / (RRF_K + c.bm25Rank);
    const inBoth = c.denseRank !== null && c.bm25Rank !== null ? 1 : 0;

    const dTokens = tokenize(c.text);
    const dSet = new Set(dTokens);
    let overlap = 0;
    for (const t of qUnique) if (dSet.has(t)) overlap++;
    const termOverlap = qUnique.size ? overlap / qUnique.size : 0;

    const dBigrams = bigrams(dTokens);
    let bigramOverlap = 0;
    for (const bg of qBigrams) if (dBigrams.has(bg)) bigramOverlap++;

    const dNorm = normalizeText(c.text);
    const exact = qNorm !== "" && ` ${dNorm} `.includes(` ${qNorm} `) ? 1 : 0;
    const numMatch = qNumeric.some((t) => dSet.has(t)) ? 1 : 0;

    let firstPos = 1.0;
    const dLen = c.len;
    if (dLen > 0) {
      const idx = dTokens.findIndex((t) => qUnique.has(t));
      if (idx >= 0) firstPos = idx / dLen;
    }

    return [
      dense,
      bm25,
      dRank,
      sRank,
      rrf,
      inBoth,
      maxDense - dense,
      maxBm25 > 0 ? bm25 / maxBm25 : 0,
      qTokens.length,
      dLen,
      termOverlap,
      bigramOverlap,
      exact,
      numMatch,
      firstPos,
    ];
  });
}

export function toRecord(vec: readonly number[]): Record<FeatureName, number> {
  const r = {} as Record<FeatureName, number>;
  FEATURE_NAMES.forEach((n, i) => (r[n] = vec[i]));
  return r;
}
