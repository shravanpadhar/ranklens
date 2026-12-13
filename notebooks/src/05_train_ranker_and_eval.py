# %% [markdown]
# # 05 · Train LightGBM LambdaRank + evaluate (+ cross-encoder upper bound)
#
# **Accelerator: GPU T4 (for the cross-encoder). Inputs:** outputs of notebooks 01, 02, 03 and 04.
#
# Trains LambdaMART on the 15 features, evaluates every method on the **test** split, runs ablations and
# exports the artifacts the app needs: `ranker.json`, `feature_spec.json`, `ranker_cases.json`,
# `metrics.json`, `examples.json`.

# %%
#@@COMMON@@

# %%
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "lightgbm", "sentence-transformers"], check=True)

import random

import lightgbm as lgb
import numpy as np
import pandas as pd
import torch

FN = features.FEATURE_NAMES
data = {s: pd.read_parquet(find_input(f"features_{s}.parquet")).sort_values(["qid", "pid"], kind="stable").reset_index(drop=True) for s in ["train", "valid", "test"]}
runs = {s: pd.read_parquet(find_input(f"runs_{s}.parquet")) for s in ["test"]}
corpus = pd.read_parquet(find_input("corpus.parquet")).set_index("pid")
qtext = pd.read_parquet(find_input("queries_test.parquet")).set_index("qid")["query"].to_dict()
stats = json.loads(find_input("corpus_stats.json").read_text())
ann = json.loads(find_input("ann_benchmark.json").read_text())
qchecks = json.loads(find_input("index_checks.json").read_text())
cand_recall = json.loads(find_input("candidate_recall.json").read_text())


def qrels_of(split):
    q = {}
    for qid, pid, rel in pd.read_csv(find_input(f"qrels_{split}.tsv"), sep="\t", header=None).itertuples(index=False):
        q.setdefault(int(qid), set()).add(int(pid))
    return q


qrels_test = qrels_of("test")
for s, df in data.items():
    print(s, df.shape, "queries", df.qid.nunique(), "positives", int(df.label.sum()))

# %% [markdown]
# ## Train

# %%
PARAMS = dict(
    objective="lambdarank", metric="ndcg", eval_at=[10], num_leaves=31, learning_rate=0.05,
    min_data_in_leaf=50, feature_fraction=0.8, bagging_seed=SEED, feature_fraction_seed=SEED,
    seed=SEED, deterministic=True, verbose=-1, num_threads=4,
)


def train(cols):
    def ds(df, ref=None):
        return lgb.Dataset(df[cols].to_numpy(np.float64), label=df["label"].to_numpy(), group=df.groupby("qid", sort=False).size().to_numpy(), reference=ref, free_raw_data=False)

    dtrain = ds(data["train"])
    dvalid = ds(data["valid"], dtrain)
    return lgb.train(PARAMS, dtrain, num_boost_round=1000, valid_sets=[dvalid], valid_names=["valid"],
                     callbacks=[lgb.early_stopping(50, verbose=False), lgb.log_evaluation(100)])


t0 = time.time()
booster = train(FN)
print("best_iteration", booster.best_iteration, "in", round(time.time() - t0), "s")


# %% [markdown]
# ## Evaluate on test

# %%
def ranked_by(df, score_col):
    out = {}
    for qid, g in df.groupby("qid", sort=False):
        g = g.sort_values([score_col, "pid"], ascending=[False, True], kind="stable")
        out[int(qid)] = g["pid"].astype(int).tolist()
    return out


test = data["test"].copy()
t0 = time.perf_counter()
test["ltr"] = booster.predict(test[FN].to_numpy(np.float64), num_iteration=booster.best_iteration)
ltr_ms_per_query = (time.perf_counter() - t0) * 1000 / test.qid.nunique()

run_bm25 = {int(r.qid): list(r.sparse_ids) for r in runs["test"].itertuples()}
run_dense = {int(r.qid): list(r.dense_ids) for r in runs["test"].itertuples()}
run_hybrid = ranked_by(test, "rrf_score")
run_ltr = ranked_by(test, "ltr")

# Cross-encoder upper bound: rerank the same union candidates (GPU, offline only)
from sentence_transformers import CrossEncoder

ce = CrossEncoder("cross-encoder/ms-marco-MiniLM-L6-v2", device="cuda" if torch.cuda.is_available() else "cpu")
t0 = time.perf_counter()
ce_scores = []
for qid, g in test.groupby("qid", sort=False):
    pairs = [(qtext[qid], corpus.at[int(p), "text"]) for p in g["pid"]]
    ce_scores.extend(ce.predict(pairs, batch_size=256, show_progress_bar=False).tolist())
ce_ms_per_query = (time.perf_counter() - t0) * 1000 / test.qid.nunique()
test["ce"] = ce_scores
run_ce = ranked_by(test, "ce")


def ev(run):
    r = metrics.evaluate(run, qrels_test)
    return {"recall_10": r["Recall@10"], "recall_100": r["Recall@100"], "mrr_10": r["MRR@10"], "ndcg_10": r["nDCG@10"], "map": r["MAP"]}


methods = [
    {"id": "bm25", "label": "BM25", **ev(run_bm25), "note": "Pinecone sparse, IDF in query"},
    {"id": "dense", "label": "Dense (e5-large, ANN)", **ev(run_dense), "note": "Pinecone serverless, multilingual-e5-large"},
    {"id": "hybrid", "label": "Hybrid (RRF)", **ev(run_hybrid), "note": "RRF k=60 over the union"},
    {"id": "hybrid_ltr", "label": "Hybrid + LTR", **ev(run_ltr), "note": "LightGBM LambdaMART, 15 features"},
    {"id": "cross_encoder", "label": "Cross-encoder (offline)", **ev(run_ce), "note": "ms-marco-MiniLM-L6-v2 on the union, GPU"},
]
pd.DataFrame(methods).set_index("label")

# %% [markdown]
# ## Ablations + feature importance

# %%
GROUPS = {
    "without dense features": [f for f in FN if f not in ("dense_score", "dense_rank", "dense_gap")],
    "without BM25 features": [f for f in FN if f not in ("bm25_score", "bm25_rank", "bm25_norm")],
    "without lexical-overlap features": [f for f in FN if f not in ("term_overlap", "bigram_overlap", "exact_phrase", "num_match", "first_pos")],
    "only rrf_score": ["rrf_score"],
}
ablations = [{"name": "all 15 features", "ndcg_10": methods[3]["ndcg_10"], "mrr_10": methods[3]["mrr_10"]}]
for name, cols in GROUPS.items():
    b = train(cols)
    t = test.copy()
    t["s"] = b.predict(t[cols].to_numpy(np.float64), num_iteration=b.best_iteration)
    r = ev(ranked_by(t, "s"))
    ablations.append({"name": name, "ndcg_10": r["ndcg_10"], "mrr_10": r["mrr_10"]})
print(pd.DataFrame(ablations))

gain = booster.feature_importance("gain", iteration=booster.best_iteration)
importance = sorted([{"feature": f, "gain": float(g)} for f, g in zip(FN, gain)], key=lambda x: -x["gain"])
print(pd.DataFrame(importance))

# %% [markdown]
# ## Export artifacts

# %%
KEEP_SPLIT = {"split_feature", "threshold", "decision_type", "default_left", "missing_type", "internal_value", "left_child", "right_child"}


def slim(node):
    if "leaf_value" in node:
        return {"leaf_value": node["leaf_value"]}
    out = {k: node[k] for k in KEEP_SPLIT}
    out["left_child"] = slim(node["left_child"])
    out["right_child"] = slim(node["right_child"])
    return out


dump = booster.dump_model(num_iteration=booster.best_iteration)
version = f"ltr-v1-{time.strftime('%Y%m%d')}"
ranker = {
    "version": version,
    "feature_names": dump["feature_names"],
    "trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "best_iteration": int(booster.best_iteration),
    "num_trees": len(dump["tree_info"]),
    "params": {k: v for k, v in PARAMS.items() if k not in ("num_threads", "verbose")},
    "tree_info": [{"tree_structure": slim(t["tree_structure"])} for t in dump["tree_info"]],
}
assert ranker["feature_names"] == FN, "feature order drifted"
p = save_json(ranker, "ranker.json")
assert p.stat().st_size < 3 * 1024 * 1024, "ranker.json > 3 MB: lower num_leaves or cap trees"

save_json({"version": "v1", "feature_names": FN, "rrf_k": features.RRF_K, "absent_rank": features.ABSENT_RANK, "top_k_per_retriever": 100}, "feature_spec.json")

rng = np.random.default_rng(SEED)
idx = rng.choice(len(test), size=min(200, len(test)), replace=False)
X = test[FN].to_numpy(np.float64)[idx]
Y = booster.predict(X, num_iteration=booster.best_iteration)
save_json({"model_version": version, "cases": [{"x": x.tolist(), "y": float(y)} for x, y in zip(X, Y)]}, "ranker_cases.json")

# %% [markdown]
# ## Examples where LTR moved a relevant passage up vs hybrid

# %%
moves = []
for qid, rel in qrels_test.items():
    h, l = run_hybrid.get(qid, []), run_ltr.get(qid, [])
    for pid in rel:
        if pid in h and pid in l:
            hr, lr = h.index(pid) + 1, l.index(pid) + 1
            if lr == 1 and hr > lr:
                moves.append({"q": qtext[qid], "qid": int(qid), "pid": int(pid), "hybrid_rank": hr, "ltr_rank": lr})
moves.sort(key=lambda x: (-(x["hybrid_rank"] - x["ltr_rank"]), x["qid"]))
examples = [m_ for m_ in moves if 3 <= len(m_["q"].split()) <= 9][:12]
save_json({"source": "test split, LTR moved a relevant passage to #1", "examples": examples}, "examples.json")

# %% [markdown]
# ## metrics.json (one file for the /metrics page)

# %%
tm = runs["test"]
metrics_json = {
    "status": "ready",
    "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "model_version": version,
    "dataset": {
        "source": stats["source"], "corpus_size": stats["N"], "queries": stats["queries"],
        "avg_passage_tokens": stats["avg_passage_tokens"], "avg_passage_chars": stats["avg_passage_chars"],
        "rel_per_query": stats["rel_per_query"]["test"],
    },
    "methods": methods,
    "candidates": cand_recall.get("test", {}),
    "ann": ann,
    "ann_production": {
        "recall_at_10": qchecks["ann_recall_at_10_production"],
        "inference_cosine_min": qchecks["inference_cosine_min"],
        "inference_parity_ok": qchecks["inference_parity_ok"],
    },
    "ablations": ablations,
    "feature_importance": importance,
    "ranker": {"best_iteration": int(booster.best_iteration), "num_trees": ranker["num_trees"], "num_leaves": PARAMS["num_leaves"]},
    "latency": {
        "offline": [
            {"stage": "Pinecone batch #1 (dense + BM25)", "ms": float(tm["batch1_ms"].median()), "where": "Kaggle → Pinecone, p50"},
            {"stage": "Pinecone batch #2 ($in rescoring)", "ms": float(tm["batch2_ms"].median()), "where": "Kaggle → Pinecone, p50"},
            {"stage": "LightGBM predict (per query)", "ms": ltr_ms_per_query, "where": "Kaggle CPU, Python"},
            {"stage": "Cross-encoder rerank (per query)", "ms": ce_ms_per_query, "where": "Kaggle GPU T4"},
        ],
    },
    "live": None,
}
save_json(metrics_json, "metrics.json")
print(pd.DataFrame(methods)[["label", "recall_100", "mrr_10", "ndcg_10"]].to_string(index=False))
if methods[3]["ndcg_10"] <= methods[2]["ndcg_10"]:
    print("\n⚠️ LTR did not beat hybrid RRF on nDCG@10. Report this honestly; see Phase 5 'Done when'.")

# %%
print(sorted(os.listdir(OUT)))
print("DONE ✅")
