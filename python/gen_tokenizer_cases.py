"""Writes data/fixtures/tokenizer_cases.json from the Python tokenizer (tiny, safe to run locally).

    python python/gen_tokenizer_cases.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python"))

from ranklens import sparse, tokenizer  # noqa: E402

CASES = [
    "what is the capital of australia",
    "What Is The Capital Of Australia?",
    "",
    "   ",
    "the of and a an",
    "Hello, world! How's it going?",
    "U.S.A. vs. U.K.",
    "COVID-19 symptoms in 2020",
    "iPhone 15 Pro Max price",
    "café naïve résumé",
    "Ｆｕｌｌｗｉｄｔｈ ＡＳＣＩＩ １２３",
    "“smart quotes” and ‘single’ ones",
    "don't won't can't shouldn't",
    "a b c 1 2 3",
    "repeat repeat repeat token token",
    "e-mail e‑mail (non-breaking hyphen)",
    "x² + y² = z²",
    "ﬁnance ﬂow (ligatures)",
    "temperature 98.6°F",
    "C++ and C# programming",
    "$100,000 salary",
    "tab\tseparated\nnew line",
    "emoji 🚀 rocket launch",
    "Ⅻ roman numeral twelve",
    "İstanbul ISTANBUL istanbul",
    "straße STRASSE",
    "how long does it take to boil an egg",
    "define photosynthesis",
    "1st 2nd 3rd 4th",
    "ALL STOPWORDS: is it the of",
]


def main() -> None:
    out = []
    for text in CASES:
        toks = tokenizer.tokenize(text)
        idx, vals = sparse.query_vector(toks)
        out.append(
            {
                "text": text,
                "normalized": tokenizer.normalize_text(text),
                "tokens": toks,
                "indices": [tokenizer.token_index(t) for t in toks],
                "query_vector": {"indices": idx, "values": vals},
                "doc_vector": dict(zip(("indices", "values"), sparse.doc_vector(toks, avgdl=30.0))),
            }
        )
    path = ROOT / "data" / "fixtures" / "tokenizer_cases.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"generated_by": "python/ranklens/tokenizer.py", "avgdl": 30.0, "cases": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {len(out)} cases to {path}")


if __name__ == "__main__":
    main()
