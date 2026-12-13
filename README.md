# RankLens

**An explainable two-stage search and ranking engine.** Type a question and watch it go through embedding, hybrid retrieval, candidate generation and learned ranking. Every score is shown and every stage is measured.

[![CI](https://github.com/shravanpadhar/ranklens/actions/workflows/ci.yml/badge.svg)](https://github.com/shravanpadhar/ranklens/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Live demo:** _add your Vercel URL after the first deploy_ · **Notebooks:** [`notebooks/`](notebooks/) (run on Kaggle)

<!-- docs/assets/demo.gif: record a 20-second GIF (e.g. ScreenToGif) after going live -->

```
Query → Embedding → Retrieval (dense ANN + sparse BM25) → Candidates (top-100 each) → Ranker (LambdaMART) → Results
```

## Pitch

Most "semantic search" demos are one embedding lookup with no evaluation. RankLens is built like a production search stack: multilingual-e5-large dense retrieval and BM25 sparse retrieval on Pinecone run in parallel, Reciprocal Rank Fusion merges them, and a LightGBM LambdaMART ranker reorders the candidates using 15 features. The UI shows each stage's latency, each result's dense / BM25 / RRF / LTR scores, how far the ranker moved it, and which features pushed it up or down. Offline, Kaggle notebooks measure Recall, MRR and nDCG for every method, benchmark four FAISS ANN index types, and compare the cheap ranker against a GPU cross-encoder upper bound. All of it runs on free tiers.

## Results (MS MARCO v1.1 subset, test split)

> Numbers appear here after notebooks 01–05 run. Every value is copied from [`data/metrics.json`](data/metrics.json); none are estimated.

| Method | Recall@100 | MRR@10 | nDCG@10 |
|---|---|---|---|
| BM25 | _pending_ | _pending_ | _pending_ |
| Dense (e5-large, ANN) | _pending_ | _pending_ | _pending_ |
| Hybrid (RRF) | _pending_ | _pending_ | _pending_ |
| **Hybrid + LTR** | _pending_ | _pending_ | _pending_ |
| Cross-encoder (offline upper bound) | _pending_ | _pending_ | _pending_ |

Live API latency (notebook 06, warm, cache bypassed): p50 _pending_ ms, p95 _pending_ ms.

**ANN benchmark:** FAISS Flat vs HNSW vs IVF-Flat vs IVF-PQ on ~120k × 1024 vectors (recall@10, QPS on one CPU thread, memory, build time). See the [Metrics page](#) and [`docs/experiments.md`](docs/experiments.md).

## Architecture

```mermaid
flowchart LR
  subgraph Offline["Offline · Kaggle notebooks (run once)"]
    A["MS MARCO v1.1"] --> B["01 corpus + splits"] --> C["02 e5-large embeddings + FAISS benchmark"] --> D["03 upload to Pinecone"] --> E["04 candidates + features (same path as live)"] --> F["05 LambdaMART + cross-encoder bound"]
  end
  F -- "ranker.json, metrics.json" --> R[("GitHub")] -- "deploy" --> V
  subgraph Online["Online · always on, free"]
    U["Browser"] -->|"/api/search"| V["Vercel function"]
    V --> UP[("Upstash: rate limit + cache")]
    V -->|"query embedding (Pinecone Inference) + dense + BM25"| Q[("Pinecone Starter (free)")]
    V -->|"/api/explain"| L["Groq → Gemini → template"]
  end
```

More detail: [`docs/architecture.md`](docs/architecture.md).

## Design decisions

1. **Two-stage retrieve-then-rank.** Retrieval optimizes recall over the whole corpus; the ranker optimizes precision on ~100–200 candidates. Union recall is the ranker's ceiling and is reported.
2. **Hybrid retrieval.** Dense catches paraphrases; BM25 catches exact terms, numbers and rare names. RRF (k = 60) needs no score calibration.
3. **Feature parity by construction.** Training features come from the same Pinecone indexes via the same two-batch procedure as the live API. Shared JSON fixtures check that Python and TypeScript produce identical tokens, sparse vectors, features and ranker predictions.
4. **LightGBM over a live cross-encoder.** LambdaMART on 15 features runs in a few ms on Vercel CPU as a ~100-line TypeScript tree walker. The cross-encoder is measured offline; the gap is the price of free.
5. **The LLM is decoration, not a dependency.** Ranking is deterministic; explanations degrade Groq → Gemini → template.
6. **Least privilege.** All keys are server-only environment variables; passage text for explanations is fetched by id on the server.

## Reproduce

| Step | Where | What |
|---|---|---|
| `01_build_corpus` | Kaggle CPU | corpus, splits, qrels, tokenizer fixture |
| `02_embed_and_ann_benchmark` | Kaggle GPU T4 | e5-large embeddings, FAISS benchmark, dense metrics |
| `03_upload_to_pinecone` | Kaggle CPU | indexes, upload, inference parity, production ANN recall |
| `04_candidates_and_features` | Kaggle CPU | two-batch candidates, 15 features, candidate recall |
| `05_train_ranker_and_eval` | Kaggle GPU T4 | LambdaMART, cross-encoder, ablations, artifacts |
| `06_live_eval` | Kaggle CPU | live metrics + latency against the deployed API |

Notebooks are generated from readable sources in `notebooks/src/` with `python python/build_notebooks.py`.

Local development (light; no ML runs locally):

```bash
npm install
cp .env.example .env.local   # fill in values, then: npm run setup:pinecone
npm run dev
npm run test -- --run        # Vitest: parity, ranker, API routes (mocked)
npm run lint && npx tsc --noEmit
node scripts/check-artifacts.mjs
```

## Limitations

A 120k-passage subset built around the query set is easier than full MS MARCO, so absolute numbers are not leaderboard-comparable (relative comparisons hold). No stemming in v1. Feature contributions are approximate (Saabas). Pinecone Starter has monthly free quotas (storage, reads, writes, embedding tokens); the API reports when one runs out, and a GitHub Action checks health every 3 days. Full list: [`docs/limitations.md`](docs/limitations.md).

## Tech stack

Next.js (App Router) + TypeScript + Tailwind CSS on Vercel Hobby · Pinecone Starter (serverless dense + sparse, Pinecone Inference) · multilingual-e5-large · FAISS · LightGBM · Groq / Gemini · Upstash Redis · zod · Vitest + msw · Playwright + axe (CI only) · Kaggle notebooks · GitHub Actions.

## What I learned

_Write this in your own words after the numbers are in: what surprised you about BM25 vs dense, where LTR helped or didn't, and what the ANN benchmark showed about recall vs latency._

## Resume summary

_Fill in once results exist, e.g.:_ Built RankLens, a two-stage hybrid search engine (Pinecone dense + BM25, RRF, LightGBM LambdaMART) on MS MARCO with Python↔TypeScript feature parity tests; Hybrid + LTR reached nDCG@10 of X vs Y for BM25, served at p95 Z ms on a free-tier stack.

## License

MIT
