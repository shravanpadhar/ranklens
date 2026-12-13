# %% [markdown]
# # 03 · Upload to Pinecone (CPU, Internet ON)
#
# **Inputs:** notebook 01 + 02 outputs. **Secret:** `PINECONE_API_KEY`.
#
# Creates (if missing) two serverless indexes on AWS us-east-1 (the free Starter region):
# * `ranklens-dense`  1024-d cosine, vectors from notebook 02 (`intfloat/multilingual-e5-large`, "passage: ")
# * `ranklens-sparse` sparse dotproduct, BM25 document weights (IDF goes into the query vector, see data/idf.json)
#
# Uploads ~120k records to each (about 0.7M of the 2M free monthly write units), then checks:
# 1. Pinecone Inference query vectors vs local e5-large query vectors (cosine ≥ 0.99)
# 2. Pinecone ANN top-10 vs exact FAISS top-10 on 50 test queries ("ANN recall in production")

# %%
#@@COMMON@@

# %%
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "faiss-cpu", "sentence-transformers"], check=True)

from concurrent.futures import ThreadPoolExecutor

import faiss
import numpy as np
import pandas as pd
from ranklens import pinecone_io
from ranklens.idf import IdfTable

pc = pinecone_io.Pinecone(secret("PINECONE_API_KEY"))
pc.ensure_indexes()
print("dense host :", pc.dense)
print("sparse host:", pc.sparse)

corpus = pd.read_parquet(find_input("corpus.parquet"))
emb = np.load(find_input("corpus_emb.npy")).astype(np.float32)
stats = json.loads(find_input("corpus_stats.json").read_text())
idf = IdfTable.load(find_input("idf.json"))
assert len(corpus) == len(emb), "corpus and embeddings are misaligned"
assert emb.shape[1] == pinecone_io.DIM, f"expected {pinecone_io.DIM}-d vectors, got {emb.shape[1]}"
print(len(corpus), emb.shape, "avgdl", stats["avgdl"], "idf N", idf.N)

# %%
before = pc.stats()
print("vectors already in the indexes:", before)
if before["dense"] not in (0, len(corpus)) or before["sparse"] not in (0, len(corpus)):
    print("partial upload found → clearing and re-uploading")
    pc.delete_all()
    time.sleep(10)
SKIP = pc.stats() == {"dense": len(corpus), "sparse": len(corpus)}
print("skip upload (already complete):", SKIP)

# %%
rows = list(corpus[["pid", "text", "len"]].itertuples(index=False))


def meta(pid, text, ln):
    return {"pid": int(pid), "text": text, "len": int(ln)}


def dense_batch(start, size=64):
    vecs = []
    for (pid, text, ln), v in zip(rows[start : start + size], emb[start : start + size]):
        vecs.append({"id": str(int(pid)), "values": [round(float(x), 6) for x in v], "metadata": meta(pid, text, ln)})
    pc.upsert(pc.dense, vecs)
    return len(vecs)


def sparse_batch(start, size=200):
    vecs = []
    for pid, text, ln in rows[start : start + size]:
        idx, vals = sparse.doc_vector(tokenizer.tokenize(text), stats["avgdl"])
        if not idx:
            continue  # a passage with no indexable tokens cannot match a keyword query anyway
        vecs.append({"id": str(int(pid)), "sparseValues": {"indices": idx, "values": [round(x, 6) for x in vals]}, "metadata": meta(pid, text, ln)})
    if vecs:
        pc.upsert(pc.sparse, vecs)
    return len(vecs)


if not SKIP:
    for name, fn, size in (("dense", dense_batch, 64), ("sparse", sparse_batch, 200)):
        t0 = time.time()
        done = 0
        starts = list(range(0, len(rows), size))
        with ThreadPoolExecutor(max_workers=4) as ex:
            for i, n in enumerate(ex.map(fn, starts)):
                done += n
                if i % 200 == 0:
                    print(f"{name}: {done:>7} / {len(rows)}  ({time.time() - t0:.0f}s)")
        print(f"{name} upload done in {time.time() - t0:.0f}s")

# Serverless indexes count new records after a short delay.
for _ in range(60):
    s = pc.stats()
    if s["dense"] >= len(corpus) and s["sparse"] >= len(corpus) - 50:
        break
    time.sleep(10)
print("index stats:", s)

# %% [markdown]
# ## Check 1: Pinecone Inference vs local multilingual-e5-large

# %%
from sentence_transformers import SentenceTransformer

local = SentenceTransformer("intfloat/multilingual-e5-large", device="cpu")
probe = pd.read_parquet(find_input("queries_test.parquet"))["query"].head(5).tolist()
hosted = np.array(pc.embed(probe, "query"), dtype=np.float32)
hosted /= np.linalg.norm(hosted, axis=1, keepdims=True)
loc = local.encode(["query: " + q for q in probe], normalize_embeddings=True)
cosines = [float(a @ b) for a, b in zip(hosted, loc)]
inference_cos_min = min(cosines)
print("inference cosine per probe:", [round(c, 5) for c in cosines])
print("✅ parity ok" if inference_cos_min >= 0.99 else "⚠️ PARITY FAILED → see docs/limitations.md (embedding fallback)")

# %% [markdown]
# ## Check 2: Pinecone ANN vs exact top-10 on 50 test queries + two-batch latency from Kaggle

# %%
qtest = pd.read_parquet(find_input("queries_test.parquet")).head(50)
qemb = np.load(find_input("queries_test_emb.npy"))[:50].astype(np.float32)
flat = faiss.IndexFlatIP(emb.shape[1])
flat.add(emb)
_, exact_rows = flat.search(qemb, 10)
pids = corpus["pid"].to_numpy()

recalls, lat = [], []
for (qid, q), vec, ex_rows in zip(qtest.itertuples(index=False), qemb, exact_rows):
    approx = pc.query(pc.dense, {"vector": vec.tolist(), "topK": 10, "includeMetadata": False})
    recalls.append(len({int(m["id"]) for m in approx} & {int(pids[r]) for r in ex_rows}) / 10)
    t0 = time.perf_counter()
    pc.two_batch(q, vec, idf)
    lat.append((time.perf_counter() - t0) * 1000)

index_checks = {
    "dense_vectors": int(s["dense"]),
    "sparse_vectors": int(s["sparse"]),
    "embed_model": pinecone_io.EMBED_MODEL,
    "inference_cosine_min": inference_cos_min,
    "inference_parity_ok": bool(inference_cos_min >= 0.99),
    "ann_recall_at_10_production": float(np.mean(recalls)),
    "two_batch_latency_ms_from_kaggle": {"p50": float(np.percentile(lat, 50)), "p95": float(np.percentile(lat, 95))},
}
save_json(index_checks, "index_checks.json")
print(json.dumps(index_checks, indent=2))

# %% [markdown]
# Copy these two hosts into `.env.local`, Vercel env vars and Kaggle Secrets
# (`PINECONE_DENSE_HOST`, `PINECONE_SPARSE_HOST`). They are also printed by `npm run setup:pinecone`.

# %%
print("PINECONE_DENSE_HOST=" + pc.dense.replace("https://", ""))
print("PINECONE_SPARSE_HOST=" + pc.sparse.replace("https://", ""))
print("DONE ✅")
