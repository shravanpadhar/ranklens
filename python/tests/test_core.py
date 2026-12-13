"""Python side of the parity tests (run in CI with pytest; pure Python, no deps)."""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python"))

from ranklens import features, metrics, sparse, tokenizer  # noqa: E402

FIX = ROOT / "data" / "fixtures"


def test_fnv_known_values():
    assert tokenizer.fnv1a32("") == 0x811C9DC5
    assert tokenizer.fnv1a32("a") == 0xE40C292C
    assert tokenizer.fnv1a32("foobar") == 0xBF9CF968


def test_tokenizer_fixture():
    data = json.loads((FIX / "tokenizer_cases.json").read_text(encoding="utf-8"))
    avgdl = data["avgdl"]
    for c in data["cases"]:
        toks = tokenizer.tokenize(c["text"])
        assert toks == c["tokens"], c["text"]
        assert [tokenizer.token_index(t) for t in toks] == c["indices"]
        qi, qv = sparse.query_vector(toks)
        assert qi == c["query_vector"]["indices"] and qv == c["query_vector"]["values"]
        di, dv = sparse.doc_vector(toks, avgdl)
        assert di == c["doc_vector"]["indices"]
        assert all(abs(a - b) < 1e-12 for a, b in zip(dv, c["doc_vector"]["values"]))


def test_feature_fixture_if_present():
    p = FIX / "feature_cases.json"
    if not p.exists():
        return
    data = json.loads(p.read_text(encoding="utf-8"))
    for case in data["cases"]:
        ctx = features.query_context(case["query"])
        cands = [features.Candidate(**c) for c in case["candidates"]]
        got = features.compute_features(ctx, cands)
        for row, exp in zip(got, case["expected"]):
            assert all(abs(a - b) < 1e-9 for a, b in zip(row, exp))


def test_idf_matches_ts_formula():
    from ranklens.idf import IdfTable, idf_query_vector, idf_value

    assert abs(idf_value(100, 1) - math.log(1 + 99.5 / 1.5)) < 1e-12
    t = IdfTable.from_corpus([["capital", "australia"], ["capital"], ["egg"]])
    assert t.N == 3 and t.df[tokenizer.token_index("capital")] == 2
    js = t.to_json()
    assert js["indices"] == [tokenizer.token_index("capital")]  # only df >= 2 stored
    loaded = IdfTable(js["N"], dict(zip(js["indices"], js["df"])))
    idx, vals = idf_query_vector(["capital", "egg"], loaded)
    w = dict(zip(idx, vals))
    assert abs(w[tokenizer.token_index("egg")] - idf_value(3, 1)) < 1e-12
    assert abs(w[tokenizer.token_index("capital")] - idf_value(3, 2)) < 1e-12
    # placeholder → weight 1.0
    assert idf_query_vector(["egg"], IdfTable(0, {}))[1] == [1.0]


def test_metrics_known_answers():
    rel = {3, 7}
    ranked = [1, 3, 5, 7, 9]
    assert metrics.mrr_at_k(ranked, rel) == 0.5
    assert metrics.recall_at_k(ranked, rel, 2) == 0.5
    exp = (1 / math.log2(3) + 1 / math.log2(5)) / (1 + 1 / math.log2(3))
    assert abs(metrics.ndcg_at_k(ranked, rel) - exp) < 1e-12
    assert abs(metrics.average_precision(ranked, rel) - (0.5 + 0.5) / 2) < 1e-12
