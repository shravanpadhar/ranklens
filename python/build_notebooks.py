"""Builds notebooks/*.ipynb from the percent-format sources in notebooks/src/*.py.

    python python/build_notebooks.py

`#@@COMMON@@` inside a cell is replaced by the code cell of notebooks/src/_common.py.
Pure JSON writing; nothing is executed. Notebooks run on Kaggle only.
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "notebooks" / "src"
CELL = re.compile(r"^# %%( \[markdown\])?[^\n]*$", re.M)


def cells_of(text: str):
    parts = CELL.split(text)
    # split → [pre, md_flag, body, md_flag, body, ...]
    out = []
    for i in range(1, len(parts), 2):
        is_md = bool(parts[i])
        body = parts[i + 1].strip("\n")
        if not body.strip():
            continue
        if is_md:
            body = "\n".join(line[2:] if line.startswith("# ") else line.lstrip("#") for line in body.splitlines())
        out.append(("markdown" if is_md else "code", body))
    return out


def to_nb(cells):
    nb_cells = []
    for kind, body in cells:
        lines = body.splitlines(keepends=True)
        c = {"cell_type": kind, "metadata": {}, "source": lines}
        if kind == "code":
            c.update(execution_count=None, outputs=[])
        nb_cells.append(c)
    return {
        "cells": nb_cells,
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
            "kaggle": {"accelerator": "none", "isInternetEnabled": True},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }


def main():
    common = [b for k, b in cells_of((SRC / "_common.py").read_text(encoding="utf-8")) if k == "code"][0]
    for src in sorted(SRC.glob("0*.py")):
        cells = [(k, common if b.strip() == "#@@COMMON@@" else b) for k, b in cells_of(src.read_text(encoding="utf-8"))]
        dst = ROOT / "notebooks" / (src.stem + ".ipynb")
        dst.write_text(json.dumps(to_nb(cells), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print("wrote", dst.relative_to(ROOT), f"({len(cells)} cells)")


if __name__ == "__main__":
    main()
