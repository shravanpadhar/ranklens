"""Shared tokenizer. MUST match lib/retrieval/tokenizer.ts exactly.

normalize: NFKC -> lowercase
tokens:    every char not in [a-z0-9] -> space, split on whitespace
drop:      stopwords (data/stopwords.json); tokens of length 1 unless a digit
index:     FNV-1a 32-bit over the token's UTF-8 bytes -> uint32
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import List

_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def _find_stopwords() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        cand = parent / "data" / "stopwords.json"
        if cand.exists():
            return cand
    raise FileNotFoundError("data/stopwords.json not found above " + str(here))


STOPWORDS = frozenset(json.loads(_find_stopwords().read_text(encoding="utf-8")))


def fnv1a32(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def normalize_text(text: str) -> str:
    return _NON_ALNUM.sub(" ", unicodedata.normalize("NFKC", text).lower()).strip()


def raw_tokens(text: str) -> List[str]:
    n = normalize_text(text)
    return n.split(" ") if n else []


def _keep(t: str) -> bool:
    if t in STOPWORDS:
        return False
    if len(t) == 1 and not ("0" <= t <= "9"):
        return False
    return True


def tokenize(text: str) -> List[str]:
    return [t for t in raw_tokens(text) if _keep(t)]


def token_index(token: str) -> int:
    return fnv1a32(token)
