"""BM25 IDF for query weights. MUST match lib/retrieval/idf.ts.

Pinecone sparse indexes score by plain dot product, so IDF goes into the query vector:
query value = ln(1 + (N - df + 0.5) / (df + 0.5)); doc value = BM25 tf saturation (sparse.doc_vector).
"""

from __future__ import annotations

import json
import math
from collections import Counter
from pathlib import Path
from typing import Dict, Iterable, List, Tuple

from .tokenizer import token_index


def idf_value(n: int, df: int) -> float:
    return math.log(1 + (n - df + 0.5) / (df + 0.5))


class IdfTable:
    def __init__(self, n: int, df_by_index: Dict[int, int]):
        self.N = n
        self.df = df_by_index

    @property
    def ready(self) -> bool:
        return self.N > 0

    def weight(self, index: int) -> float:
        if not self.ready:
            return 1.0
        return idf_value(self.N, self.df.get(index, 1))

    @classmethod
    def load(cls, path) -> "IdfTable":
        d = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(int(d["N"]), dict(zip(d["indices"], d["df"])))

    @classmethod
    def from_corpus(cls, token_lists: Iterable[List[str]]) -> "IdfTable":
        """df per hashed index (a document counts once per index, so colliding tokens share a df)."""
        counter: Counter = Counter()
        n = 0
        for toks in token_lists:
            n += 1
            counter.update({token_index(t) for t in toks})
        return cls(n, dict(counter))

    def to_json(self) -> dict:
        items = sorted((i, df) for i, df in self.df.items() if df >= 2)
        return {"N": self.N, "indices": [i for i, _ in items], "df": [df for _, df in items]}


def idf_query_vector(tokens: Iterable[str], idf: IdfTable) -> Tuple[List[int], List[float]]:
    m: Dict[int, float] = {}
    for t in dict.fromkeys(tokens):
        i = token_index(t)
        m[i] = m.get(i, 0.0) + idf.weight(i)
    idx = sorted(m)
    return idx, [m[i] for i in idx]
