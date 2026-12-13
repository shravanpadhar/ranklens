"""IR metrics, binary relevance. MUST match lib/metrics.ts."""

from __future__ import annotations

import math
from typing import Collection, Sequence


def mrr_at_k(ranked: Sequence[int], relevant: Collection[int], k: int = 10) -> float:
    for i, pid in enumerate(ranked[:k]):
        if pid in relevant:
            return 1.0 / (i + 1)
    return 0.0


def recall_at_k(ranked: Sequence[int], relevant: Collection[int], k: int) -> float:
    if not relevant:
        return 0.0
    top = set(ranked[:k])
    return sum(1 for r in relevant if r in top) / len(relevant)


def ndcg_at_k(ranked: Sequence[int], relevant: Collection[int], k: int = 10) -> float:
    if not relevant:
        return 0.0
    dcg = sum(1.0 / math.log2(i + 2) for i, pid in enumerate(ranked[:k]) if pid in relevant)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(min(len(relevant), k)))
    return dcg / idcg


def average_precision(ranked: Sequence[int], relevant: Collection[int]) -> float:
    if not relevant:
        return 0.0
    hits, s = 0, 0.0
    for i, pid in enumerate(ranked):
        if pid in relevant:
            hits += 1
            s += hits / (i + 1)
    return s / len(relevant)


def evaluate(run: dict, qrels: dict, k_recall=(10, 100)) -> dict:
    """run: qid -> ranked pid list; qrels: qid -> set of relevant pids. Means over qids in qrels."""
    qids = [q for q in qrels if qrels[q]]
    out = {"MRR@10": 0.0, "nDCG@10": 0.0, "MAP": 0.0}
    for k in k_recall:
        out[f"Recall@{k}"] = 0.0
    for q in qids:
        ranked = run.get(q, [])
        rel = qrels[q]
        out["MRR@10"] += mrr_at_k(ranked, rel, 10)
        out["nDCG@10"] += ndcg_at_k(ranked, rel, 10)
        out["MAP"] += average_precision(ranked, rel)
        for k in k_recall:
            out[f"Recall@{k}"] += recall_at_k(ranked, rel, k)
    n = max(len(qids), 1)
    return {m: v / n for m, v in out.items()} | {"queries": len(qids)}
