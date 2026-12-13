"""BM25 document weights for the Pinecone sparse index (IDF goes in the query, see idf.py). MUST match lib/retrieval/sparse.ts."""

from __future__ import annotations

from typing import Dict, Iterable, List, Tuple

from .tokenizer import token_index

BM25_K1 = 1.2
BM25_B = 0.75


def _to_sorted(m: Dict[int, float]) -> Tuple[List[int], List[float]]:
    idx = sorted(m)
    return idx, [m[i] for i in idx]


def query_vector(tokens: Iterable[str]) -> Tuple[List[int], List[float]]:
    m: Dict[int, float] = {}
    for t in dict.fromkeys(tokens):  # unique, order kept
        i = token_index(t)
        m[i] = m.get(i, 0.0) + 1.0
    return _to_sorted(m)


def doc_vector(tokens: List[str], avgdl: float, k1: float = BM25_K1, b: float = BM25_B) -> Tuple[List[int], List[float]]:
    tf: Dict[str, int] = {}
    for t in tokens:
        tf[t] = tf.get(t, 0) + 1
    dl = len(tokens)
    norm = k1 * (1 - b + (b * dl) / avgdl)
    m: Dict[int, float] = {}
    for t, f in tf.items():
        i = token_index(t)
        m[i] = m.get(i, 0.0) + (f * (k1 + 1)) / (f + norm)
    return _to_sorted(m)
