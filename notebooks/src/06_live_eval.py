# %% [markdown]
# # 06 · Live evaluation against the deployed API
#
# **CPU, Internet ON. Inputs:** notebook 01 output (test queries + qrels) and notebook 05 output (`metrics.json`).
# **Secrets:** `RANKLENS_API_URL` (e.g. `https://ranklens.vercel.app`), `EVAL_TOKEN`.
#
# Calls `/api/search` for 200 test queries × 4 modes with `x-eval-token` (bypasses rate limit and cache),
# computes live MRR@10 / nDCG@10 / Recall@10 and latency p50/p95, and appends a `live` section to `metrics.json`.

# %%
#@@COMMON@@

# %%
import numpy as np
import pandas as pd
import requests

API = secret("RANKLENS_API_URL").rstrip("/")
TOKEN = secret("EVAL_TOKEN")
N = 200
MODES = ["bm25", "dense", "hybrid", "hybrid_ltr"]

qdf = pd.read_parquet(find_input("queries_test.parquet")).head(N)
qrels = {}
for qid, pid, rel in pd.read_csv(find_input("qrels_test.tsv"), sep="\t", header=None).itertuples(index=False):
    qrels.setdefault(int(qid), set()).add(int(pid))

print(requests.get(f"{API}/api/health", timeout=20).json())

# %%
sess = requests.Session()
sess.headers.update({"content-type": "application/json", "x-eval-token": TOKEN})
# warm-up (cold start + Pinecone cache)
for q in qdf["query"].head(5):
    sess.post(f"{API}/api/search", json={"q": q, "mode": "hybrid_ltr", "k": 10}, timeout=30)

live = []
for mode in MODES:
    run, client_ms, server_ms, errors = {}, [], [], 0
    for qid, q in qdf[["qid", "query"]].itertuples(index=False):
        t0 = time.perf_counter()
        r = sess.post(f"{API}/api/search", json={"q": q, "mode": mode, "k": 10}, timeout=30)
        client_ms.append((time.perf_counter() - t0) * 1000)
        if not r.ok:
            errors += 1
            continue
        body = r.json()
        run[int(qid)] = [x["pid"] for x in body["results"]]
        server_ms.append(body["timings"]["total_ms"])
    sub = {q: qrels[q] for q in run if q in qrels}
    m_ = metrics.evaluate(run, sub, k_recall=(10,))
    live.append({
        "mode": mode, "queries": len(run), "errors": errors,
        "mrr_10": m_["MRR@10"], "ndcg_10": m_["nDCG@10"], "recall_10": m_["Recall@10"],
        "server_p50_ms": float(np.percentile(server_ms, 50)) if server_ms else None,
        "server_p95_ms": float(np.percentile(server_ms, 95)) if server_ms else None,
        "client_p50_ms": float(np.percentile(client_ms, 50)),
        "client_p95_ms": float(np.percentile(client_ms, 95)),
    })
    print(live[-1])

# %%
mpath = find_input("metrics.json")
mj = json.loads(mpath.read_text())
mj["live"] = {
    "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "api": API, "queries": N, "k": 10,
    "note": "server_* = timings.total_ms reported by the API (warm, cache bypassed); client_* includes Kaggle→Vercel network",
    "modes": live,
}
save_json(mj, "metrics.json")
print(pd.DataFrame(live).to_string(index=False))
print("DONE ✅")
