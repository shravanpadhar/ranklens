"""Ranker features. MUST match lib/ranking/features.ts exactly (same order, same float operations)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Optional, Sequence

from .tokenizer import normalize_text, tokenize

RRF_K = 60
ABSENT_RANK = 101
FEATURE_VERSION = "v1"
FEATURE_NAMES = [
    "dense_score",
    "bm25_score",
    "dense_rank",
    "bm25_rank",
    "rrf_score",
    "in_both",
    "dense_gap",
    "bm25_norm",
    "q_len",
    "d_len",
    "term_overlap",
    "bigram_overlap",
    "exact_phrase",
    "num_match",
    "first_pos",
]

_DIGIT = re.compile(r"[0-9]")


@dataclass
class Candidate:
    pid: int
    text: str
    len: int
    dense: Optional[float]
    bm25: Optional[float]
    dense_rank: Optional[int]
    bm25_rank: Optional[int]


@dataclass
class QueryContext:
    tokens: List[str]
    normalized: str


def query_context(q: str) -> QueryContext:
    return QueryContext(tokens=tokenize(q), normalized=normalize_text(q))


def _bigrams(tokens: Sequence[str]) -> set:
    return {f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1)}


def compute_features(ctx: QueryContext, cands: Sequence[Candidate]) -> List[List[float]]:
    max_dense = float("-inf")
    max_bm25 = 0.0
    for c in cands:
        d = c.dense if c.dense is not None else 0.0
        b = c.bm25 if c.bm25 is not None else 0.0
        if d > max_dense:
            max_dense = d
        if b > max_bm25:
            max_bm25 = b

    q_tokens = ctx.tokens
    q_unique = list(dict.fromkeys(q_tokens))
    q_unique_set = set(q_unique)
    q_bigrams = _bigrams(q_tokens)
    q_numeric = [t for t in q_unique if _DIGIT.search(t)]
    q_norm = ctx.normalized

    rows: List[List[float]] = []
    for c in cands:
        dense = c.dense if c.dense is not None else 0.0
        bm25 = c.bm25 if c.bm25 is not None else 0.0
        d_rank = c.dense_rank if c.dense_rank is not None else ABSENT_RANK
        s_rank = c.bm25_rank if c.bm25_rank is not None else ABSENT_RANK
        rrf = 0.0
        if c.dense_rank is not None:
            rrf += 1 / (RRF_K + c.dense_rank)
        if c.bm25_rank is not None:
            rrf += 1 / (RRF_K + c.bm25_rank)
        in_both = 1 if (c.dense_rank is not None and c.bm25_rank is not None) else 0

        d_tokens = tokenize(c.text)
        d_set = set(d_tokens)
        overlap = sum(1 for t in q_unique if t in d_set)
        term_overlap = overlap / len(q_unique) if q_unique else 0

        d_bigrams = _bigrams(d_tokens)
        bigram_overlap = sum(1 for bg in q_bigrams if bg in d_bigrams)

        d_norm = normalize_text(c.text)
        exact = 1 if (q_norm != "" and f" {q_norm} " in f" {d_norm} ") else 0
        num_match = 1 if any(t in d_set for t in q_numeric) else 0

        first_pos = 1.0
        d_len = c.len
        if d_len > 0:
            for i, t in enumerate(d_tokens):
                if t in q_unique_set:
                    first_pos = i / d_len
                    break

        rows.append(
            [
                dense,
                bm25,
                d_rank,
                s_rank,
                rrf,
                in_both,
                max_dense - dense,
                bm25 / max_bm25 if max_bm25 > 0 else 0,
                len(q_tokens),
                d_len,
                term_overlap,
                bigram_overlap,
                exact,
                num_match,
                first_pos,
            ]
        )
    return rows
