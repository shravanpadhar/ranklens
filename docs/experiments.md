# Experiments

Every number here must come from `data/metrics.json` (written by notebooks 02–06). Until the notebooks have run, the tables are empty on purpose.

## Setup
- **Data:** MS MARCO v1.1, 8,000 train / 2,000 valid / 1,000 test queries (seed 42), ~120k-passage corpus (notebook 01).
- **Embeddings:** `intfloat/multilingual-e5-large` (the open weights of the model Pinecone Inference hosts), 1024-d, L2-normalized, fp16 on a Kaggle T4, with `passage: ` / `query: ` prefixes (notebook 02). Live and training queries are embedded by Pinecone Inference.
- **Index:** Pinecone Starter (free), two serverless indexes on AWS us-east-1: dense 1024-d cosine, and sparse dotproduct holding BM25 document weights (k1=1.2, b=0.75). IDF, ln(1 + (N − df + 0.5)/(df + 0.5)), is put into the query vector from `data/idf.json`, so the dot product equals BM25 (notebooks 01 + 03).
- **Candidates:** union of dense top-100 and BM25 top-100, then a `has_id` rescoring batch so every candidate has both scores (notebook 04).
- **Ranker:** LightGBM `lambdarank`, num_leaves=31, lr=0.05, min_data_in_leaf=50, feature_fraction=0.8, up to 1000 rounds with early stopping (50) on valid nDCG@10 (notebook 05).
- **Upper bound:** `cross-encoder/ms-marco-MiniLM-L6-v2` reranking the same union candidates on a GPU (offline only).
- **Metrics:** binary relevance; MRR@10, nDCG@10 (log2 discount), Recall@10/100, MAP. Implemented twice (TS + Python) with shared known-answer tests.

## 1. Main results (test split)
_Fill from `metrics.json → methods`._

| Method | Recall@100 | Recall@10 | MRR@10 | nDCG@10 |
|---|---|---|---|---|
| BM25 | | | | |
| Dense (e5-large, ANN) | | | | |
| Hybrid (RRF) | | | | |
| Hybrid + LTR | | | | |
| Cross-encoder (offline) | | | | |

## 2. Candidate generation (ranker ceiling)
_From `metrics.json → candidates`._ Dense Recall@100, BM25 Recall@100, union recall and average union size.

## 3. Ablations
_From `metrics.json → ablations`._ All features; without dense features; without BM25 features; without lexical-overlap features; only `rrf_score`.

## 4. Feature importance (gain)
_From `metrics.json → feature_importance`._

## 5. ANN benchmark (FAISS, 1 CPU thread)
_From `metrics.json → ann.rows`._ Flat (exact), HNSW M∈{16,32} × efSearch∈{32,64,128,256}, IVF-Flat nlist=1024 × nprobe∈{4,16,64}, IVF-PQ m=64 nbits=8 × nprobe∈{16,64}. Columns: recall@10 vs exact, QPS, memory (MB), build time (s). Also the production Pinecone ANN recall@10 vs exact (`ann_production`).

## 6. Latency
_From `metrics.json → latency.offline` and `live`._ Offline stage medians (Kaggle → Pinecone) and live API p50/p95 per mode (notebook 06, 200 test queries, cache bypassed).

## If LTR does not beat hybrid
Candidate fixes, in order of expected impact:
1. **More / harder negatives:** keep all union candidates per query (already) and add more training queries (e.g. 20k) since v1.1 is cheap to sample.
2. **Feature tweaks:** add BM25 on passage bigrams, a dense score from a second query formulation, or passage-level IDF statistics (sum/max IDF of matched terms).
3. **Tuning:** lower `learning_rate` with more rounds, `lambdarank_truncation_level=20`, `label_gain` unchanged (binary), smaller `num_leaves` (15) to reduce overfitting.
