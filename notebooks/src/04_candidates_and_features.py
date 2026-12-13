# %% [markdown]
# # 04 · Candidates + features via Pinecone (same path as live)
#
# **CPU, Internet ON. Inputs:** notebook 01 + 02 + 03 outputs. **Secrets:** `PINECONE_API_KEY`,
# `PINECONE_DENSE_HOST`, `PINECONE_SPARSE_HOST`.
#
# For every train/valid/test query this runs **the same two-batch procedure as `/api/search`**
# (`ranklens.pinecone_io.Pinecone.two_batch`): batch #1 = dense top-100 + BM25 top-100, union,
# batch #2 = both scores for every union member via a `pid $in [...]` filter. Query vectors come from
# **Pinecone Inference** (the exact vectors the live API gets). ~11k queries ≈ 0.1M of the 5M free
# monthly embedding tokens. Features come from `ranklens.features` (twin of `lib/ranking/features.ts`).
#
# Checkpointed per split: re-running skips splits that already have a parquet in the output.

# %%
#@@COMMON@@

# %%
import random
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict

import numpy as np
import pandas as pd
from ranklens import pinecone_io
from ranklens.idf import IdfTable

pc = pinecone_io.Pinecone(secret("PINECONE_API_KEY"), secret("PINECONE_DENSE_HOST"), secret("PINECONE_SPARSE_HOST"))
idf = IdfTable.load(find_input("idf.json"))
print(pc.stats(), "idf N", idf.N)


def load_qrels(split):
    q = {}
    for qid, pid, rel in pd.read_csv(find_input(f"qrels_{split}.tsv"), sep="\t", header=None).itertuples(index=False):
        q.setdefault(int(qid), set()).add(int(pid))
    return q


def run_query(args):
    qid, text, vec = args
    for attempt in range(5):
        try:
            cands, dense_list, sparse_list, t = pc.two_batch(text, vec, idf)
            return qid, text, cands, dense_list, sparse_list, t
        except Exception as e:  # noqa: BLE001
            time.sleep(2 ** attempt)
            last = e
    raise last


# %%
feature_cases = []
_prev = OUT / "candidate_recall.json"
recall_report = json.loads(_prev.read_text()) if _prev.exists() else {}
for split in ["test", "valid", "train"]:
    out_path = OUT / f"features_{split}.parquet"
    runs_path = OUT / f"runs_{split}.parquet"
    if out_path.exists() and runs_path.exists():
        print(split, "already done, skipping")
        continue
    qdf = pd.read_parquet(find_input(f"queries_{split}.parquet"))
    emb_path = OUT / f"queries_{split}_hosted_emb.npy"
    if emb_path.exists():
        qemb = np.load(emb_path)
    else:
        t0 = time.time()
        qemb = np.array(pc.embed(qdf["query"].tolist(), "query"), dtype=np.float32)
        np.save(emb_path, qemb)
        print(f"{split}: embedded {len(qemb)} queries with Pinecone Inference in {time.time() - t0:.0f}s")
    qrels = load_qrels(split)
    jobs = [(int(qid), q, vec.tolist()) for (qid, q), vec in zip(qdf[["qid", "query"]].itertuples(index=False), qemb)]

    rows, runs = [], []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, (qid, text, cands, dense_list, sparse_list, t) in enumerate(pool.map(run_query, jobs)):
            feats = features.compute_features(features.query_context(text), cands)
            rel = qrels.get(qid, set())
            for c, f in zip(cands, feats):
                rows.append([qid, c.pid, int(c.pid in rel), *f])
            runs.append({"qid": qid, "dense_ids": [p for p, _ in dense_list], "sparse_ids": [p for p, _ in sparse_list],
                         "batch1_ms": t["batch1_ms"], "batch2_ms": t["batch2_ms"]})
            if split == "test" and len(feature_cases) < 3 and rel:
                feature_cases.append({"query": text, "candidates": [asdict(c) for c in cands], "expected": feats})
            if i % 500 == 0:
                print(f"{split}: {i}/{len(jobs)} ({time.time() - t0:.0f}s)")

    fdf = pd.DataFrame(rows, columns=["qid", "pid", "label", *features.FEATURE_NAMES])
    fdf.to_parquet(out_path, index=False)
    rdf = pd.DataFrame(runs)
    rdf.to_parquet(runs_path, index=False)

    # Candidate generation quality = the ranker's ceiling
    rep = {"dense": [], "bm25": [], "union": [], "union_size": []}
    for r in runs:
        rel = qrels.get(r["qid"], set())
        if not rel:
            continue
        union = list(dict.fromkeys(list(r["dense_ids"]) + list(r["sparse_ids"])))
        rep["dense"].append(metrics.recall_at_k(r["dense_ids"], rel, 100))
        rep["bm25"].append(metrics.recall_at_k(r["sparse_ids"], rel, 100))
        rep["union"].append(metrics.recall_at_k(union, rel, len(union)))
        rep["union_size"].append(len(union))
    recall_report[split] = {
        "dense_recall_at_100": float(np.mean(rep["dense"])),
        "bm25_recall_at_100": float(np.mean(rep["bm25"])),
        "union_recall": float(np.mean(rep["union"])),
        "avg_union_size": float(np.mean(rep["union_size"])),
        "rows": len(fdf),
        "positives": int(fdf["label"].sum()),
    }
    print(split, recall_report[split])

save_json(recall_report, "candidate_recall.json")

# %% [markdown]
# ## Feature parity fixture for the TS test (≥ 200 real candidate rows from test queries)

# %%
if feature_cases:
    n_rows = sum(len(c["candidates"]) for c in feature_cases)
    print("feature_cases rows:", n_rows)
    save_json({"synthetic": False, "feature_names": features.FEATURE_NAMES, "cases": feature_cases}, "feature_cases.json")

# %%
print(sorted(os.listdir(OUT)))
print("DONE ✅")
