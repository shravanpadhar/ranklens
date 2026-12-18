# %% [markdown]
# Shared first cell for every RankLens notebook (inlined by python/build_notebooks.py).

# %%
REPO_URL = "https://github.com/shravanpadhar/ranklens"

import glob
import json
import os
import subprocess
import sys
import time
from pathlib import Path

# Cloned OUTSIDE /kaggle/working so it is not saved as notebook output (its data/ holds placeholders).
REPO = Path("/tmp/ranklens")
if not REPO.exists():
    subprocess.run(["git", "clone", "--depth", "1", REPO_URL, str(REPO)], check=True)
sys.path.insert(0, str(REPO / "python"))

from ranklens import features, metrics, sparse, tokenizer  # noqa: E402

SEED = 42
OUT = Path("/kaggle/working/out")
OUT.mkdir(parents=True, exist_ok=True)


def find_input(name: str) -> Path:
    """Finds a file among attached inputs (datasets or other notebooks' outputs) or this notebook's output."""
    hits = glob.glob(f"/kaggle/input/**/{name}", recursive=True) + glob.glob(str(OUT / name))
    hits = [h for h in hits if "/ranklens/data/" not in h and "/ranklens/python/" not in h]  # never a repo copy
    if not hits:
        raise FileNotFoundError(f"{name} not found. Attach the notebook that produces it via 'Add Input'.")
    return Path(sorted(hits)[0])


def secret(name: str) -> str:
    from kaggle_secrets import UserSecretsClient

    v = UserSecretsClient().get_secret(name)
    if not v:
        raise RuntimeError(f"Kaggle secret {name} is not attached (Add-ons → Secrets → tick it).")
    return v


def save_json(obj, name: str) -> Path:
    p = OUT / name
    p.write_text(json.dumps(obj, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"saved {p} ({p.stat().st_size / 1024:.1f} KB)")
    return p
