# Architecture

```mermaid
flowchart LR
  subgraph Offline["Offline (Kaggle notebooks, run once)"]
    A["MS MARCO v1.1 (HF datasets)"] --> B["01 Build corpus + splits"]
    B --> C["02 Embed with multilingual-e5-large (GPU) + FAISS ANN benchmark"]
    C --> D["03 Upload to Pinecone: dense index + BM25 sparse index + metadata"]
    D --> E["04 Candidates + features via Pinecone (same path as live)"]
    E --> F["05 Train LightGBM LambdaRank + cross-encoder upper bound"]
    F --> G["Artifacts: ranker.json, feature_spec.json, metrics.json, fixtures"]
  end

  G -- "download + commit to repo/data" --> R[("GitHub repo")]
  R -- "auto deploy" --> V

  subgraph Online["Online (always on, free)"]
    U["Browser (Next.js UI)"] -->|"POST /api/search"| V["Vercel Function (Node)"]
    V -->|"rate limit + cache"| UP[("Upstash Redis")]
    V -->|"query embedding + dense + sparse"| Q[("Pinecone Starter: dense + sparse indexes, Inference")]
    V -->|"features + LightGBM JSON (in-process)"| V
    U -->|"POST /api/explain"| V
    V -->|"LLM call"| L["Groq gpt-oss-20b → Gemini Flash-Lite fallback"]
  end

  GA["GitHub Action cron (keep-alive + e2e)"] -->|"GET /api/health?deep=1"| V
  D -.->|"admin key (Kaggle Secret)"| Q
```

## Request flow (`/api/search`, mode `hybrid_ltr`)

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as /api/search (Vercel)
  participant R as Upstash
  participant Q as Pinecone
  B->>API: {q, mode, k}
  API->>API: zod validate
  API->>R: ratelimit(ipHash) + cache get
  alt cache hit
    R-->>API: cached response
  else miss
    API->>API: tokenize q → sparse vector (FNV-1a hashed tokens)
    par batch #1
      API->>Q: embed query (multilingual-e5-large), then dense query top-100
      API->>Q: sparse BM25 query top-100
    end
    Q-->>API: two ranked lists + payload
    API->>API: union (≤200), RRF
    API->>Q: batch #2: dense + sparse filtered by has_id(union), exact
    Q-->>API: both scores for every candidate
    API->>API: 15 features → LightGBM tree walk → sort → Saabas attributions
    API->>R: cache set (1 h)
  end
  API-->>B: results + per-stage timings + counts
```

## Where each piece lives

| Concern | TypeScript (serving) | Python (training) | Parity check |
|---|---|---|---|
| Tokenizer + FNV-1a | `lib/retrieval/tokenizer.ts` | `python/ranklens/tokenizer.py` | `data/fixtures/tokenizer_cases.json` |
| BM25 sparse vectors | `lib/retrieval/sparse.ts` | `python/ranklens/sparse.py` | same fixture |
| Two-batch candidate procedure | `lib/retrieval/pinecone.ts`, `lib/retrieval/idf.ts`, `lib/search.ts` | `python/ranklens/pinecone_io.py`, `python/ranklens/idf.py` | notebook 03 (inference cosine), `idf` tests |
| Features (15) | `lib/ranking/features.ts` | `python/ranklens/features.py` | `data/fixtures/feature_cases.json` |
| Ranker | `lib/ranking/ranker.ts` (JSON tree walk) | LightGBM `booster.predict` | `data/fixtures/ranker_cases.json` |
| Metrics | `lib/metrics.ts` | `python/ranklens/metrics.py` | known-answer tests on both sides |

## Error handling

| Failure | Behavior |
|---|---|
| Pinecone down / 5xx / auth | `503 INDEX_UNAVAILABLE` "index is waking up"; UI retries every 20 s, 3 times |
| Pinecone timeout (5 s) | `504 UPSTREAM_TIMEOUT`, same UI |
| Pinecone free quota used up (429) | `503 INDEX_UNAVAILABLE` "free search quota is used up" |
| Query embedding fails | search continues with BM25 only, `degraded: "dense"` notice |
| Ranker JSON missing/invalid | `hybrid_ltr` serves hybrid results with `degraded: "ranker"` |
| Embedding unavailable | `EMBEDDING_MODE=client` → BM25 results with `degraded: "dense"` |
| Upstash missing/down | rate limit and cache fail open (search keeps working) |
| Groq 429/5xx/timeout | Gemini, then deterministic template; never an error to the UI |
