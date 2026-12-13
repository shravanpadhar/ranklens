# %% [markdown]
# # 02 · Embed with multilingual-e5-large (GPU) + FAISS ANN benchmark
#
# **Accelerator: GPU T4 x2, Internet ON. Input: notebook 01's output.** (~20–30 min)
#
# Encodes the corpus (`"passage: "` prefix) and all queries (`"query: "` prefix) with
# `intfloat/multilingual-e5-large`, the open-weights version of the model Pinecone Inference hosts
# (1024-d, normalized, fp16). The live API embeds queries with the hosted copy; notebook 03 checks they match.
# Then benchmarks
# FAISS Flat / HNSW / IVF-Flat / IVF-PQ on the corpus with the test queries (recall@10 vs exact,
# single-thread CPU QPS, memory, build time). Also computes exact dense-only retrieval metrics.

# %%
#@@COMMON@@

# %%
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "faiss-cpu", "sentence-transformers"], check=True)

import numpy as np
import pandas as pd
import faiss
import torch
from sentence_transformers import SentenceTransformer

corpus = pd.read_parquet(find_input("corpus.parquet"))
qsplits = {s: pd.read_parquet(find_input(f"queries_{s}.parquet")) for s in ["train", "valid", "test"]}
qrels_test: dict = {}
for qid, pid, rel in pd.read_csv(find_input("qrels_test.tsv"), sep="\t", header=None).itertuples(index=False):
    qrels_test.setdefault(int(qid), set()).add(int(pid))
print(len(corpus), {s: len(q) for s, q in qsplits.items()}, "cuda:", torch.cuda.is_available())

# %%
MODEL_ID = "intfloat/multilingual-e5-large"
model = SentenceTransformer(MODEL_ID, device="cuda" if torch.cuda.is_available() else "cpu")
model.max_seq_length = 512
if torch.cuda.is_available():
    model.half()


def encode(texts, prefix):
    return model.encode(
        [prefix + t for t in texts], batch_size=128, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=True
    ).astype(np.float32)


t0 = time.time()
corpus_emb = encode(corpus["text"], "passage: ")
print("corpus encoded in", round(time.time() - t0, 1), "s", corpus_emb.shape)
np.save(OUT / "corpus_emb.npy", corpus_emb)
for s, q in qsplits.items():
    # Local query vectors are used only for the FAISS benchmark below; notebook 04 uses the hosted
    # Pinecone embedding for training, which is exactly what the live API uses.
    np.save(OUT / f"queries_{s}_emb.npy", encode(q["query"], "query: "))  # same row order as queries_{s}.parquet

# %% [markdown]
# ## Exact dense retrieval (ground truth) + metrics

# %%
faiss.omp_set_num_threads(1)
xb = corpus_emb
xq = np.load(OUT / "queries_test_emb.npy")
pids = corpus["pid"].to_numpy()
d = xb.shape[1]

flat = faiss.IndexFlatIP(d)
flat.add(xb)
t0 = time.time()
D, I = flat.search(xq, 100)
flat_qps = len(xq) / (time.time() - t0)
gt10 = I[:, :10]

run = {int(qid): [int(pids[i]) for i in row] for qid, row in zip(qsplits["test"]["qid"], I)}
dense_metrics = metrics.evaluate(run, qrels_test)
print(dense_metrics)
save_json(dense_metrics, "dense_metrics.json")


# %% [markdown]
# ## ANN benchmark (single-thread CPU)

# %%
def index_mb(index) -> float:
    return faiss.serialize_index(index).nbytes / 1e6


def bench(name, params, index, build_s):
    t0 = time.time()
    _, I_ = index.search(xq, 10)
    secs = time.time() - t0
    rec = float(np.mean([len(set(a) & set(b)) / 10 for a, b in zip(I_, gt10)]))
    row = {"index": name, "params": params, "recall_at_10": rec, "qps": len(xq) / secs, "memory_mb": index_mb(index), "build_s": build_s}
    print(row)
    return row


rows = [{"index": "Flat (exact)", "params": "", "recall_at_10": 1.0, "qps": flat_qps, "memory_mb": index_mb(flat), "build_s": 0.0}]

faiss.omp_set_num_threads(os.cpu_count() or 2)  # build with all cores, search single-thread
for M in (16, 32):
    t0 = time.time()
    hnsw = faiss.IndexHNSWFlat(d, M, faiss.METRIC_INNER_PRODUCT)
    hnsw.hnsw.efConstruction = 128
    hnsw.add(xb)
    build = time.time() - t0
    faiss.omp_set_num_threads(1)
    for ef in (32, 64, 128, 256):
        hnsw.hnsw.efSearch = ef
        rows.append(bench("HNSW", f"M={M}, efSearch={ef}", hnsw, build))
    faiss.omp_set_num_threads(os.cpu_count() or 2)

nlist = 1024
quant = faiss.IndexFlatIP(d)
t0 = time.time()
ivf = faiss.IndexIVFFlat(quant, d, nlist, faiss.METRIC_INNER_PRODUCT)
ivf.train(xb)
ivf.add(xb)
build = time.time() - t0
faiss.omp_set_num_threads(1)
for nprobe in (4, 16, 64):
    ivf.nprobe = nprobe
    rows.append(bench("IVF-Flat", f"nlist={nlist}, nprobe={nprobe}", ivf, build))

faiss.omp_set_num_threads(os.cpu_count() or 2)
quant2 = faiss.IndexFlatIP(d)
t0 = time.time()
PQ_M = 64  # must divide d = 1024
ivfpq = faiss.IndexIVFPQ(quant2, d, nlist, PQ_M, 8, faiss.METRIC_INNER_PRODUCT)
ivfpq.train(xb)
ivfpq.add(xb)
build = time.time() - t0
faiss.omp_set_num_threads(1)
for nprobe in (16, 64):
    ivfpq.nprobe = nprobe
    rows.append(bench("IVF-PQ", f"nlist={nlist}, m={PQ_M}, nbits=8, nprobe={nprobe}", ivfpq, build))

ann = {"n_corpus": int(len(xb)), "n_queries": int(len(xq)), "dim": d, "threads": 1, "model": MODEL_ID, "rows": rows}
save_json(ann, "ann_benchmark.json")
pd.DataFrame(rows)

# %%
print(sorted(os.listdir(OUT)))
print("DONE ✅")
