"""Writes a SYNTHETIC data/fixtures/feature_cases.json so the TS parity test runs before Kaggle.
Notebook 04 overwrites it with 200 real candidate rows. Tiny, safe to run locally.

    python python/gen_feature_cases.py
"""

import json
import random
import sys
from dataclasses import asdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python"))

from ranklens import features, tokenizer  # noqa: E402

QUERIES = [
    "what is the capital of australia",
    "covid 19 symptoms 2020",
    "how long to boil an egg",
    "the of and",
]
PASSAGES = [
    "Canberra is the capital of Australia, not Sydney.",
    "The capital of Australia is Canberra. It was chosen in 1908.",
    "Symptoms of COVID 19 in 2020 included fever and cough.",
    "Boil an egg for about 9 minutes for a firm yolk.",
    "Photosynthesis converts light energy into chemical energy.",
    "",
    "Australia capital",
]


def main() -> None:
    rng = random.Random(42)
    cases = []
    for q in QUERIES:
        cands = []
        for pid, text in enumerate(PASSAGES):
            dense_rank = rng.choice([None, rng.randint(1, 100)])
            bm25_rank = rng.choice([None, rng.randint(1, 100)])
            if dense_rank is None and bm25_rank is None:
                dense_rank = 50
            cands.append(
                features.Candidate(
                    pid=pid,
                    text=text,
                    len=len(tokenizer.tokenize(text)),
                    dense=round(rng.uniform(-0.1, 0.9), 6),
                    bm25=None if rng.random() < 0.3 else round(rng.uniform(0, 25), 6),
                    dense_rank=dense_rank,
                    bm25_rank=bm25_rank,
                )
            )
        ctx = features.query_context(q)
        cases.append(
            {
                "query": q,
                "candidates": [asdict(c) for c in cands],
                "expected": features.compute_features(ctx, cands),
            }
        )
    out = {"synthetic": True, "feature_names": features.FEATURE_NAMES, "cases": cases}
    path = ROOT / "data" / "fixtures" / "feature_cases.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {len(cases)} synthetic feature cases to {path}")


if __name__ == "__main__":
    main()
