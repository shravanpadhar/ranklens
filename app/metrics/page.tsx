import type { Metadata } from "next";
import { AnnBenchmarkChart } from "@/components/AnnBenchmarkChart";
import { BarList, LatencyChart } from "@/components/LatencyChart";
import { MetricsTable, n0, n1, n3 } from "@/components/MetricsTable";
import { metricsData as m, type AnnRow, type LiveRow, type MethodRow } from "@/lib/metricsData";

export const metadata: Metadata = { title: "Metrics" };

function Section({ id, title, children, intro }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-[20px] font-semibold">
        {title}
      </h2>
      {intro && <p className="max-w-3xl text-[14px] text-muted">{intro}</p>}
      {children}
    </section>
  );
}

function Pending() {
  return (
    <div role="status" className="rounded-[10px] border border-warn-ink/30 bg-warn-bg px-4 py-4 text-warn-ink">
      <p className="font-medium">Offline results are pending.</p>
      <p className="text-[14px]">
        The numbers on this page come only from the Kaggle notebooks (01–05) in the repo. They have not been run yet, so nothing is shown rather than made-up numbers.
      </p>
    </div>
  );
}

export default function MetricsPage() {
  const ready = m.status === "ready";
  const d = m.dataset;
  const best = (k: keyof MethodRow) => Math.max(...m.methods.filter((r) => r.id !== "cross_encoder").map((r) => r[k] as number));

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Offline evaluation</h1>
        <p className="max-w-3xl text-muted">
          Test split of {n0(d.queries.test)} MS MARCO v1.1 queries against a {n0(d.corpus_size)}-passage corpus. Relative comparisons between methods are the point: the subset is easier than full MS MARCO, so absolute numbers are not leaderboard-comparable.
        </p>
        {m.generated_at && (
          <p className="font-mono text-[12px] text-muted">
            generated {m.generated_at} · model {m.model_version}
          </p>
        )}
      </header>

      {!ready && <Pending />}

      {ready && (
        <>
          <Section id="ranking" title="Retrieval and ranking quality" intro="Bold row = best non-oracle method. The cross-encoder reranks the same candidates on a GPU offline and is the quality ceiling; the gap to LTR is the price of a free CPU-only stack.">
            <MetricsTable<MethodRow>
              caption="Test split, binary relevance. Recall@100 for reranked methods is computed over the reranked union."
              rows={m.methods}
              highlight={(r) => r.id !== "cross_encoder" && r.ndcg_10 === best("ndcg_10")}
              columns={[
                { key: "label", label: "Method", render: (r) => r.label },
                { key: "r100", label: "Recall@100", numeric: true, render: (r) => n3(r.recall_100) },
                { key: "r10", label: "Recall@10", numeric: true, render: (r) => n3(r.recall_10) },
                { key: "mrr", label: "MRR@10", numeric: true, render: (r) => n3(r.mrr_10) },
                { key: "ndcg", label: "nDCG@10", numeric: true, render: (r) => n3(r.ndcg_10) },
              ]}
            />
          </Section>

          {m.candidates.union_recall !== undefined && (
            <Section id="candidates" title="Candidate generation (the ranker's ceiling)" intro="The ranker can only reorder what retrieval found, so union recall caps every reranking method.">
              <BarList
                label="Recall of relevant passages in the candidate set (test split)"
                unit=""
                items={[
                  { name: "Dense top-100", value: m.candidates.dense_recall_at_100 ?? 0 },
                  { name: "BM25 top-100", value: m.candidates.bm25_recall_at_100 ?? 0 },
                  { name: `Union (avg ${n1(m.candidates.avg_union_size)} passages)`, value: m.candidates.union_recall ?? 0 },
                ]}
              />
            </Section>
          )}

          {m.ablations.length > 0 && (
            <Section id="ablations" title="Ablations" intro="LightGBM retrained with feature groups removed, evaluated on the test split.">
              <MetricsTable
                caption="LTR ablations"
                rows={m.ablations}
                columns={[
                  { key: "name", label: "Features", render: (r) => r.name },
                  { key: "ndcg", label: "nDCG@10", numeric: true, render: (r) => n3(r.ndcg_10) },
                  { key: "mrr", label: "MRR@10", numeric: true, render: (r) => n3(r.mrr_10) },
                ]}
              />
            </Section>
          )}

          {m.feature_importance.length > 0 && (
            <Section id="importance" title="Feature importance">
              <BarList label="LightGBM total gain per feature" unit="" items={m.feature_importance.map((f) => ({ name: f.feature, value: f.gain }))} />
            </Section>
          )}

          {m.ann && (
            <Section
              id="ann"
              title="ANN benchmark (FAISS)"
              intro={`${n0(m.ann.n_corpus)} vectors × ${m.ann.dim} dims, ${n0(m.ann.n_queries)} test queries, single CPU thread. Recall is measured against exact (Flat) top-10.${m.ann_production ? ` In production, the Pinecone serverless index reaches recall@10 = ${n3(m.ann_production.recall_at_10)} vs exact search.` : ""}`}
            >
              <AnnBenchmarkChart rows={m.ann.rows} />
              <MetricsTable<AnnRow>
                caption="FAISS index settings (the chart above shows the same data)"
                rows={m.ann.rows}
                columns={[
                  { key: "i", label: "Index", render: (r) => r.index },
                  { key: "p", label: "Params", render: (r) => <span className="font-mono text-[12px]">{r.params || "–"}</span> },
                  { key: "rec", label: "Recall@10", numeric: true, render: (r) => n3(r.recall_at_10) },
                  { key: "qps", label: "QPS", numeric: true, render: (r) => n0(r.qps) },
                  { key: "mem", label: "Memory MB", numeric: true, render: (r) => n1(r.memory_mb) },
                  { key: "b", label: "Build s", numeric: true, render: (r) => n1(r.build_s) },
                ]}
              />
            </Section>
          )}

          {m.latency.offline.length > 0 && (
            <Section id="latency" title="Latency">
              <LatencyChart rows={m.latency.offline} />
              {m.live && (
                <MetricsTable<LiveRow>
                  caption={`Live API (${m.live.queries} test queries, k=${m.live.k}, ${m.live.generated_at}). ${m.live.note}`}
                  rows={m.live.modes}
                  columns={[
                    { key: "m", label: "Mode", render: (r) => r.mode },
                    { key: "mrr", label: "MRR@10", numeric: true, render: (r) => n3(r.mrr_10) },
                    { key: "ndcg", label: "nDCG@10", numeric: true, render: (r) => n3(r.ndcg_10) },
                    { key: "p50", label: "server p50 ms", numeric: true, render: (r) => n0(r.server_p50_ms) },
                    { key: "p95", label: "server p95 ms", numeric: true, render: (r) => n0(r.server_p95_ms) },
                    { key: "err", label: "Errors", numeric: true, render: (r) => r.errors },
                  ]}
                />
              )}
            </Section>
          )}
        </>
      )}

      <Section id="dataset" title="Dataset card">
        <dl className="grid gap-x-6 gap-y-2 rounded-[10px] border border-line bg-surface p-4 text-[14px] sm:grid-cols-[max-content_1fr]">
          <dt className="text-muted">Source</dt>
          <dd>{d.source}</dd>
          <dt className="text-muted">Corpus</dt>
          <dd className="font-mono">{n0(d.corpus_size)} passages (all candidates of the selected queries + random distractors)</dd>
          <dt className="text-muted">Queries</dt>
          <dd className="font-mono">
            train {n0(d.queries.train)} · valid {n0(d.queries.valid)} · test {n0(d.queries.test)} (seed 42)
          </dd>
          <dt className="text-muted">Avg passage</dt>
          <dd className="font-mono">{d.avg_passage_tokens ? `${n1(d.avg_passage_tokens)} tokens · ${n0(d.avg_passage_chars)} chars` : "–"}</dd>
          <dt className="text-muted">Relevant / test query</dt>
          <dd className="font-mono">{d.rel_per_query ? n3(d.rel_per_query) : "–"}</dd>
        </dl>
      </Section>
    </div>
  );
}
