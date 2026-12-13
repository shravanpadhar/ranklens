// BM25 IDF for query weights. MUST match python/ranklens/idf.py.
//
// Pinecone sparse indexes score by plain dot product (no IDF modifier), so IDF goes into the QUERY vector:
//   doc value   = tf·(k1+1) / (tf + k1·(1 − b + b·dl/avgdl))   (lib/retrieval/sparse.ts docVector)
//   query value = idf(t) = ln(1 + (N − df + 0.5) / (df + 0.5))
//   dot product = classic BM25 (Lucene/Robertson IDF).
//
// data/idf.json (written by notebook 01) stores df per hashed token index, only for df ≥ 2.
// A token missing from the table has df = 1 (or 0, in which case it matches nothing and its weight is irrelevant).
import table from "@/data/idf.json";
import { tokenIndex } from "./tokenizer";
import type { SparseVector } from "./sparse";

interface IdfFile {
  placeholder?: boolean;
  N: number;
  indices: number[];
  df: number[];
}

export function idfValue(N: number, df: number): number {
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

export class IdfTable {
  readonly N: number;
  private readonly dfByIndex: Map<number, number>;

  constructor(file: IdfFile) {
    this.N = file.N;
    this.dfByIndex = new Map(file.indices.map((ix, i) => [ix, file.df[i]]));
  }

  get ready(): boolean {
    return this.N > 0;
  }

  /** IDF for a hashed token index. With no table yet (placeholder), every term weighs 1.0. */
  weight(index: number): number {
    if (!this.ready) return 1.0;
    return idfValue(this.N, this.dfByIndex.get(index) ?? 1);
  }
}

let shared: IdfTable | null = null;
export function idfTable(): IdfTable {
  if (!shared) shared = new IdfTable(table as IdfFile);
  return shared;
}

/** Query sparse vector with IDF weights: unique tokens, collisions sum, sorted indices. */
export function idfQueryVector(tokens: readonly string[], idf: IdfTable = idfTable()): SparseVector {
  const m = new Map<number, number>();
  for (const t of new Set(tokens)) {
    const i = tokenIndex(t);
    m.set(i, (m.get(i) ?? 0) + idf.weight(i));
  }
  const indices = [...m.keys()].sort((a, b) => a - b);
  return { indices, values: indices.map((i) => m.get(i)!) };
}
