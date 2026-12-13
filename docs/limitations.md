# Limitations

Stated plainly so the numbers can be read correctly.

## Data
- **Subset, not full MS MARCO.** The corpus is ~120k passages: every candidate passage of the 11,000 sampled queries plus random distractors. That is easier than the full 8.8M-passage collection, so absolute numbers are **not leaderboard-comparable**. Relative comparisons between methods (BM25 vs dense vs hybrid vs LTR) are the point.
- **Sparse labels.** MS MARCO marks usually one passage per query as `is_selected`. Many unlabeled passages are also relevant, which understates every method roughly equally.
- **Hard negatives come from Bing.** v1.1 candidates were retrieved by Bing, so negatives are topically close. This helps LTR training but is not the same distribution as random web text.

## Retrieval
- **No stemming in v1.** BM25 misses morphological variants ("boil" / "boiling"). Dense retrieval partly compensates.
- **FNV-1a hashing.** Different tokens can share a 32-bit index. Collisions are summed (documented in the tokenizer spec); at ~120k passages the effect is negligible but non-zero.
- **HNSW + int8 quantization** trade a little recall for speed and memory; the production recall@10 vs exact search is measured in notebook 03 and shown on the Metrics page.

## Ranking
- **15 cheap features.** LambdaMART on retrieval scores and lexical-overlap features cannot read the passage the way a cross-encoder does. The offline cross-encoder row on the Metrics page shows the gap ("the price of free").
- **Approximate attributions.** "Why here?" uses Saabas path contributions, which are fast and sum exactly to the prediction but are not SHAP values; they can over-credit features split near the root.
- **If LTR does not beat hybrid RRF** on the test split, the Metrics page and README report that as is.

## Serving
- **Pinecone Starter free quotas** (about 2 GB storage, 2M write units and 1M read units per month, 5M embedding tokens per month; check app.pinecone.io → Usage). The upload uses roughly 0.7M write units; each live LTR search costs four index queries and one embedding call. When a quota runs out Pinecone returns 429 and the API answers "free search quota is used up" instead of failing silently. Starter indexes live only in AWS us-east-1 (the same region as Vercel iad1).
- **Qdrant was the first choice** (one collection with HNSW, int8 quantization and a native IDF modifier), but its free cluster now asks for a payment method, which breaks the no-card rule. Pinecone needs no card.
- **Two indexes instead of one.** Pinecone keeps dense and sparse vectors in separate indexes for this setup, so batch #1 and batch #2 are each two parallel requests. IDF lives in the query vector (`data/idf.json`, df ≥ 2 only), so retraining the corpus means regenerating `idf.json`.
- **Embedding fallback.** If Pinecone Inference fails (outage or quota), search serves BM25 results with a visible notice. `EMBEDDING_MODE=off` forces that mode.

## Phase 0 decisions

Record the outcome of `npm run setup:pinecone` here:

| Check | Result | Notes |
|---|---|---|
| Pinecone indexes created on us-east-1 with no card | ✅ 2026-12-11 | `ranklens-dense` (1024 cosine), `ranklens-sparse` (dotproduct) |
| Hosted multilingual-e5-large embedding works | ✅ 2026-12-11 | 1024-d; embed ~0.6 s, query 0.25–0.4 s from a laptop; dense + sparse + `$in` filter return the expected passage first |
| Inference vs local e5-large cosine (notebook 03) | _pending_ | |
| Groq `openai/gpt-oss-20b` returns 200 (`npm run verify:groq`) | ✅ 2026-12-11 | 632 ms; free limits 1000 requests/day, 8000 tokens/min |
| Upstash Redis REST reachable | ✅ 2026-12-11 | PING → PONG |
