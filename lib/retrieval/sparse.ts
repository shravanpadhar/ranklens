// BM25 document weights for the Pinecone sparse index. MUST match python/ranklens/sparse.py.
// IDF is NOT stored here: it goes into the query vector (lib/retrieval/idf.ts), so dot product = BM25.
import { tokenIndex } from "./tokenizer";

export interface SparseVector {
  indices: number[];
  values: number[];
}

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

function toSorted(m: Map<number, number>): SparseVector {
  const indices = [...m.keys()].sort((a, b) => a - b);
  return { indices, values: indices.map((i) => m.get(i)!) };
}

/** Query: 1.0 per unique token; hash collisions between different tokens sum. */
export function queryVector(tokens: readonly string[]): SparseVector {
  const m = new Map<number, number>();
  for (const t of new Set(tokens)) {
    const i = tokenIndex(t);
    m.set(i, (m.get(i) ?? 0) + 1.0);
  }
  return toSorted(m);
}

/** Document: tf·(k1+1) / (tf + k1·(1 − b + b·dl/avgdl)) per unique token; collisions sum. */
export function docVector(
  tokens: readonly string[],
  avgdl: number,
  k1: number = BM25_K1,
  b: number = BM25_B,
): SparseVector {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const dl = tokens.length;
  const norm = k1 * (1 - b + (b * dl) / avgdl);
  const m = new Map<number, number>();
  for (const [t, f] of tf) {
    const i = tokenIndex(t);
    m.set(i, (m.get(i) ?? 0) + (f * (k1 + 1)) / (f + norm));
  }
  return toSorted(m);
}
