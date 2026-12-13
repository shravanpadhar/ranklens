# %% [markdown]
# # 01 · Build corpus + splits (CPU, Internet ON)
#
# MS MARCO v1.1 → 8,000 train / 2,000 valid / 1,000 test queries (seed 42) and a ~120k-passage corpus:
# every candidate passage of those queries (deduplicated by normalized-text hash) plus random distractors
# from other v1.1 train queries. Outputs go to `/kaggle/working/out/`.

# %%
#@@COMMON@@

# %%
import hashlib
import random

import pandas as pd
from datasets import load_dataset

CORPUS_TARGET = 120_000
N_TRAIN, N_VALID, N_TEST = 8_000, 2_000, 1_000

ds = load_dataset("microsoft/ms_marco", "v1.1")
print(ds)


# %%
def has_positive(row) -> bool:
    return any(s == 1 for s in row["passages"]["is_selected"])


train_pool = [r for r in ds["train"] if has_positive(r)]
valid_pool = [r for r in ds["validation"] if has_positive(r)]
rng = random.Random(SEED)
rng.shuffle(train_pool)
rng.shuffle(valid_pool)

splits = {
    "train": train_pool[:N_TRAIN],
    "valid": train_pool[N_TRAIN : N_TRAIN + N_VALID],
    "test": valid_pool[:N_TEST],
}
distractor_pool = train_pool[N_TRAIN + N_VALID :]
print({k: len(v) for k, v in splits.items()}, "distractor queries:", len(distractor_pool))

# %%
pid_by_hash: dict = {}
corpus: list = []  # (pid, text, url)


def add_passage(text: str, url) -> int | None:
    norm = tokenizer.normalize_text(text)
    if not norm:
        return None
    h = hashlib.sha1(norm.encode("utf-8")).hexdigest()
    if h in pid_by_hash:
        return pid_by_hash[h]
    pid = len(corpus)
    pid_by_hash[h] = pid
    corpus.append((pid, text.strip(), url or None))
    return pid


queries = {k: [] for k in splits}
qrels = {k: [] for k in splits}
for split, rows in splits.items():
    for r in rows:
        qid = int(r["query_id"])
        queries[split].append((qid, r["query"]))
        p = r["passages"]
        for text, sel, url in zip(p["passage_text"], p["is_selected"], p["url"]):
            pid = add_passage(text, url)
            if pid is not None and sel == 1:
                qrels[split].append((qid, pid, 1))

print("passages from query candidates:", len(corpus))
for r in distractor_pool:
    if len(corpus) >= CORPUS_TARGET:
        break
    p = r["passages"]
    for text, url in zip(p["passage_text"], p["url"]):
        if len(corpus) >= CORPUS_TARGET:
            break
        add_passage(text, url)
print("corpus size:", len(corpus))

# %%
corpus_df = pd.DataFrame(corpus, columns=["pid", "text", "url"])
corpus_df["len"] = corpus_df["text"].map(lambda t: len(tokenizer.tokenize(t)))
avgdl = float(corpus_df["len"].mean())
corpus_df.to_parquet(OUT / "corpus.parquet", index=False)

for split in splits:
    qdf = pd.DataFrame(queries[split], columns=["qid", "query"]).drop_duplicates("qid")
    qdf.to_parquet(OUT / f"queries_{split}.parquet", index=False)
    rel = pd.DataFrame(qrels[split], columns=["qid", "pid", "rel"]).drop_duplicates()
    rel.to_csv(OUT / f"qrels_{split}.tsv", sep="\t", index=False, header=False)

rel_counts = {s: pd.DataFrame(qrels[s], columns=["qid", "pid", "rel"]).drop_duplicates().groupby("qid").size() for s in splits}
corpus_stats = {
    "N": int(len(corpus_df)),
    "avgdl": avgdl,
    "k1": sparse.BM25_K1,
    "b": sparse.BM25_B,
    "tokenizer": "v1-nfkc-lower-alnum-stop-fnv1a32",
    "stopwords": len(tokenizer.STOPWORDS),
    "seed": SEED,
    "source": "microsoft/ms_marco v1.1 (Hugging Face)",
    "queries": {s: int(len(set(q for q, _ in queries[s]))) for s in splits},
    "avg_passage_chars": float(corpus_df["text"].str.len().mean()),
    "avg_passage_tokens": avgdl,
    "rel_per_query": {s: float(rel_counts[s].mean()) for s in splits},
    "built_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
}
save_json(corpus_stats, "corpus_stats.json")

# IDF table for BM25 query weights (Pinecone sparse = plain dot product, so IDF lives in the query vector).
from ranklens.idf import IdfTable

idf = IdfTable.from_corpus(tokenizer.tokenize(t) for t in corpus_df["text"])
idf_json = idf.to_json()
print("vocab (hashed indices):", len(idf.df), "stored with df >= 2:", len(idf_json["indices"]))
(OUT / "idf.json").write_text(json.dumps(idf_json, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"saved idf.json ({(OUT / 'idf.json').stat().st_size / 1e6:.2f} MB)")

# %% [markdown]
# ## Dataset card

# %%
print(json.dumps(corpus_stats, indent=2))
print("\nSample passage:", corpus_df.sample(1, random_state=SEED)["text"].iloc[0][:300])

# %% [markdown]
# ## Tokenizer parity fixture (for the TS test)

# %%
FIXED = [
    "what is the capital of australia", "What Is The Capital Of Australia?", "", "   ", "the of and a an",
    "Hello, world! How's it going?", "U.S.A. vs. U.K.", "COVID-19 symptoms in 2020", "iPhone 15 Pro Max price",
    "café naïve résumé", "Ｆｕｌｌｗｉｄｔｈ ＡＳＣＩＩ １２３", "“smart quotes” and ‘single’ ones",
    "don't won't can't shouldn't", "a b c 1 2 3", "repeat repeat repeat token token",
    "e-mail e‑mail (non-breaking hyphen)", "x² + y² = z²", "ﬁnance ﬂow (ligatures)", "temperature 98.6°F",
    "C++ and C# programming", "$100,000 salary", "tab\tseparated\nnew line", "emoji 🚀 rocket launch",
    "Ⅻ roman numeral twelve", "İstanbul ISTANBUL istanbul", "straße STRASSE",
]
texts = FIXED + [q for _, q in queries["test"][:20]] + corpus_df.sample(30, random_state=SEED)["text"].tolist()
cases = []
for text in texts:
    toks = tokenizer.tokenize(text)
    qi, qv = sparse.query_vector(toks)
    di, dv = sparse.doc_vector(toks, avgdl=30.0)
    cases.append({
        "text": text, "normalized": tokenizer.normalize_text(text), "tokens": toks,
        "indices": [tokenizer.token_index(t) for t in toks],
        "query_vector": {"indices": qi, "values": qv}, "doc_vector": {"indices": di, "values": dv},
    })
save_json({"generated_by": "notebook 01", "avgdl": 30.0, "cases": cases}, "tokenizer_cases.json")

# %%
print(sorted(os.listdir(OUT)))
print("DONE ✅")
