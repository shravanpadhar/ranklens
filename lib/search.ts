import "server-only";
import { env } from "@/lib/env";
import { topContributions } from "@/lib/ranking/attribution";
import { computeFeatures, queryContext, toRecord, type CandidateInput } from "@/lib/ranking/features";
import { getRanker } from "@/lib/ranking/ranker";
import { rankMap, rrfRanking, rrfScores, unionIds } from "@/lib/retrieval/fusion";
import { idfQueryVector } from "@/lib/retrieval/idf";
import { denseSearch, embedQuery, IndexError, rescoreByIds, sparseSearch, type IndexMatch } from "@/lib/retrieval/pinecone";
import type { Mode, SearchResponse, SearchResult, SearchTimings } from "@/lib/types";

export const TOP_K = 100;

const ms = (t0: number) => Math.round((performance.now() - t0) * 10) / 10;

export function modelVersion(): string {
  const { ranker } = getRanker();
  return ranker?.version ?? "none";
}

interface Passage {
  text: string;
  len: number;
}

async function timed<T>(f: () => Promise<T>): Promise<[T, number]> {
  const t = performance.now();
  const v = await f();
  return [v, ms(t)];
}

const none: Promise<[IndexMatch[], number]> = Promise.resolve([[], 0]);

/** Runs the pipeline for one query. Throws IndexError on index problems. */
export async function runSearch(q: string, mode: Mode, k: number, requestId: string): Promise<SearchResponse> {
  const tStart = performance.now();
  const timings: SearchTimings = { total_ms: 0 };
  const ctx = queryContext(q);
  const svec = idfQueryVector(ctx.tokens);
  let degraded: SearchResponse["degraded"];

  // ---- Stage 0: query embedding (Pinecone Inference). If it fails, keyword search still works. ----
  let qvec: number[] | null = null;
  if (mode !== "bm25") {
    if (env().EMBEDDING_MODE === "off") {
      degraded = "dense";
    } else {
      try {
        const [v, t] = await timed(() => embedQuery(q));
        qvec = v;
        timings.embed_ms = t;
      } catch (e) {
        if (!(e instanceof IndexError)) throw e;
        console.warn(JSON.stringify({ at: "embed", requestId, kind: e.kind, status: e.status }));
        degraded = "dense";
      }
    }
  }
  const effectiveMode: Mode = degraded === "dense" ? "bm25" : mode;

  // ---- Stage 1: retrieval (dense and sparse in parallel) ----
  const wantDense = qvec !== null;
  const wantSparse = effectiveMode !== "dense";
  const [[densePts, denseMs], [sparsePts, sparseMs]] = await Promise.all([
    wantDense ? timed(() => denseSearch(qvec!, TOP_K)) : none,
    wantSparse ? timed(() => sparseSearch(svec, TOP_K)) : none,
  ]);
  if (wantDense) timings.dense_ms = denseMs;
  if (wantSparse) timings.sparse_ms = sparseMs;

  const passages = new Map<number, Passage>();
  for (const p of [...densePts, ...sparsePts]) {
    if (!passages.has(p.id)) passages.set(p.id, { text: p.payload?.text ?? "", len: p.payload?.len ?? 0 });
  }
  const dList = densePts.map((p) => ({ id: p.id, score: p.score }));
  const sList = sparsePts.map((p) => ({ id: p.id, score: p.score }));
  const dRank = rankMap(dList);
  const sRank = rankMap(sList);
  const dScore1 = new Map(dList.map((r) => [r.id, r.score]));
  const sScore1 = new Map(sList.map((r) => [r.id, r.score]));
  const counts = { dense: dList.length, sparse: sList.length, union: 0 };

  const finish = (results: SearchResult[]): SearchResponse => {
    timings.total_ms = ms(tStart);
    return { query: q, mode, results, timings, counts, modelVersion: modelVersion(), cached: false, degraded, requestId };
  };

  const base = (id: number, rank: number): SearchResult => ({
    rank,
    pid: id,
    text: passages.get(id)?.text ?? "",
    scores: { dense: dScore1.get(id) ?? null, bm25: sScore1.get(id) ?? null, rrf: null, ltr: null },
    ranks: { dense: dRank.get(id) ?? null, bm25: sRank.get(id) ?? null, hybrid: null },
    delta: null,
  });

  if (effectiveMode === "bm25" || effectiveMode === "dense") {
    const list = effectiveMode === "bm25" ? sList : dList;
    counts.union = list.length;
    return finish(list.slice(0, k).map((r, i) => base(r.id, i + 1)));
  }

  // ---- Stage 2: fusion ----
  const tFuse = performance.now();
  const lists = [dList, sList];
  const fused = rrfRanking(lists);
  const rrf = rrfScores(lists);
  const hybridRank = new Map(fused.map((r, i) => [r.id, i + 1]));
  const union = unionIds(lists);
  counts.union = union.length;
  timings.fusion_ms = ms(tFuse);

  const { ranker } = getRanker();
  if (effectiveMode === "hybrid" || !ranker || union.length === 0) {
    if (effectiveMode === "hybrid_ltr" && !ranker) degraded = "ranker";
    return finish(
      fused.slice(0, k).map((r, i) => {
        const res = base(r.id, i + 1);
        res.scores.rrf = r.score;
        res.ranks.hybrid = i + 1;
        res.delta = 0;
        return res;
      }),
    );
  }

  // ---- Stage 3: rescoring (batch #2) → features → LightGBM ----
  const tRe = performance.now();
  const scores2 = await rescoreByIds(qvec, svec, union);
  timings.rescoring_ms = ms(tRe);

  const tFeat = performance.now();
  const cands: CandidateInput[] = union.map((id) => ({
    pid: id,
    text: passages.get(id)?.text ?? "",
    len: passages.get(id)?.len ?? 0,
    dense: scores2.dense.get(id) ?? null,
    bm25: scores2.sparse.get(id) ?? null,
    denseRank: dRank.get(id) ?? null,
    bm25Rank: sRank.get(id) ?? null,
  }));
  const X = computeFeatures(ctx, cands);
  timings.features_ms = ms(tFeat);

  const tRank = performance.now();
  const scored = cands
    .map((c, i) => ({ c, x: X[i], s: ranker.predict(X[i]) }))
    .sort((a, b) => b.s - a.s || a.c.pid - b.c.pid);
  const top = scored.slice(0, k).map(({ c, x, s }, i) => {
    const res = base(c.pid, i + 1);
    const hr = hybridRank.get(c.pid) ?? null;
    res.scores = { dense: c.dense, bm25: c.bm25 ?? 0, rrf: rrf.get(c.pid) ?? 0, ltr: s };
    res.ranks.hybrid = hr;
    res.delta = hr === null ? null : hr - (i + 1);
    res.contributions = topContributions(ranker, x, 5);
    res.features = toRecord(x);
    return res;
  });
  timings.rank_ms = ms(tRank);
  return finish(top);
}
