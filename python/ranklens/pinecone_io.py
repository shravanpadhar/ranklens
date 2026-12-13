"""Pinecone helpers for the Kaggle notebooks. Mirrors lib/retrieval/pinecone.ts and lib/search.ts.

Plain REST via `requests` (the same endpoints the live API calls), so training and serving cannot drift
because of an SDK. Needs: requests (preinstalled on Kaggle).
"""

from __future__ import annotations

import time
from typing import Dict, List, Optional, Sequence

import requests

from .features import Candidate
from .idf import IdfTable, idf_query_vector
from .tokenizer import tokenize

API_VERSION = "2025-04"
CONTROL = "https://api.pinecone.io"
DENSE_INDEX = "ranklens-dense"
SPARSE_INDEX = "ranklens-sparse"
EMBED_MODEL = "multilingual-e5-large"
DIM = 1024
TOP_K = 100
SPEC = {"serverless": {"cloud": "aws", "region": "us-east-1"}}


class Pinecone:
    def __init__(self, api_key: str, dense_host: Optional[str] = None, sparse_host: Optional[str] = None):
        self.s = requests.Session()
        self.s.headers.update({"Api-Key": api_key, "content-type": "application/json", "X-Pinecone-API-Version": API_VERSION})
        self.dense = self._h(dense_host) if dense_host else None
        self.sparse = self._h(sparse_host) if sparse_host else None

    @staticmethod
    def _h(h: str) -> str:
        return (h if h.startswith("http") else f"https://{h}").rstrip("/")

    def _req(self, method: str, url: str, body=None, tries: int = 6, timeout: int = 60):
        delay = 2.0
        for attempt in range(tries):
            try:
                r = self.s.request(method, url, json=body, timeout=timeout)
            except requests.RequestException as e:
                if attempt == tries - 1:
                    raise
                print(f"network error {e!r}; retry in {delay:.0f}s")
                time.sleep(delay)
                delay = min(delay * 2, 60)
                continue
            if r.status_code in (429, 500, 502, 503, 504) and attempt < tries - 1:
                print(f"{r.status_code} from {url.split('/')[-1]}; retry in {delay:.0f}s")
                time.sleep(delay)
                delay = min(delay * 2, 60)
                continue
            if not r.ok:
                raise RuntimeError(f"{method} {url} -> {r.status_code}: {r.text[:300]}")
            return r.json() if r.text else {}

    # ---- control plane ----
    def ensure_indexes(self) -> None:
        for body in (
            {"name": DENSE_INDEX, "dimension": DIM, "metric": "cosine", "vector_type": "dense", "spec": SPEC, "deletion_protection": "disabled"},
            {"name": SPARSE_INDEX, "metric": "dotproduct", "vector_type": "sparse", "spec": SPEC, "deletion_protection": "disabled"},
        ):
            r = self.s.get(f"{CONTROL}/indexes/{body['name']}")
            if r.status_code == 404:
                self._req("POST", f"{CONTROL}/indexes", body)
            for _ in range(100):
                d = self.s.get(f"{CONTROL}/indexes/{body['name']}").json()
                if d.get("status", {}).get("ready"):
                    host = self._h(d["host"])
                    if body["name"] == DENSE_INDEX:
                        self.dense = host
                    else:
                        self.sparse = host
                    break
                time.sleep(3)

    def stats(self) -> Dict[str, int]:
        return {
            "dense": self._req("POST", f"{self.dense}/describe_index_stats", {}).get("totalVectorCount", 0),
            "sparse": self._req("POST", f"{self.sparse}/describe_index_stats", {}).get("totalVectorCount", 0),
        }

    def delete_all(self) -> None:
        for h in (self.dense, self.sparse):
            try:
                self._req("POST", f"{h}/vectors/delete", {"deleteAll": True}, tries=2)
            except RuntimeError as e:  # empty index → 404 namespace not found
                print("delete_all:", str(e)[:120])

    # ---- inference ----
    def embed(self, texts: Sequence[str], input_type: str, batch: int = 96) -> List[List[float]]:
        out: List[List[float]] = []
        for i in range(0, len(texts), batch):
            r = self._req("POST", f"{CONTROL}/embed", {
                "model": EMBED_MODEL,
                "parameters": {"input_type": input_type, "truncate": "END"},
                "inputs": [{"text": t} for t in texts[i : i + batch]],
            })
            out.extend(d["values"] for d in r["data"])
        return out

    # ---- data plane ----
    def upsert(self, host: str, vectors: list) -> None:
        self._req("POST", f"{host}/vectors/upsert", {"vectors": vectors})

    def query(self, host: str, body: dict) -> list:
        return self._req("POST", f"{host}/query", {**body, "includeValues": False}).get("matches", [])

    def two_batch(self, query_text: str, dense_vec: Sequence[float], idf: IdfTable, top_k: int = TOP_K):
        """Exactly what /api/search does in mode hybrid_ltr (lib/search.ts).

        Returns (candidates, dense_list, sparse_list, timings); lists are [(pid, score)] from batch #1.
        """
        t0 = time.perf_counter()
        tokens = tokenize(query_text)
        idx, vals = idf_query_vector(tokens, idf)
        sv = {"indices": idx, "values": vals}
        vec = list(map(float, dense_vec))

        dense_m = self.query(self.dense, {"vector": vec, "topK": top_k, "includeMetadata": True})
        sparse_m = self.query(self.sparse, {"sparseVector": sv, "topK": top_k, "includeMetadata": True}) if idx else []
        t1 = time.perf_counter()

        dense_list = [(int(m["id"]), float(m["score"])) for m in dense_m]
        sparse_list = [(int(m["id"]), float(m["score"])) for m in sparse_m]
        payloads: Dict[int, dict] = {}
        for m in list(dense_m) + list(sparse_m):
            payloads.setdefault(int(m["id"]), m.get("metadata") or {})
        union: List[int] = list(dict.fromkeys([p for p, _ in dense_list] + [p for p, _ in sparse_list]))

        dense2: Dict[int, float] = {}
        sparse2: Dict[int, float] = {}
        if union:
            flt = {"pid": {"$in": union}}
            dense2 = {int(m["id"]): float(m["score"]) for m in self.query(self.dense, {"vector": vec, "topK": len(union), "filter": flt, "includeMetadata": False})}
            if idx:
                sparse2 = {int(m["id"]): float(m["score"]) for m in self.query(self.sparse, {"sparseVector": sv, "topK": len(union), "filter": flt, "includeMetadata": False})}
        t2 = time.perf_counter()

        d_rank = {pid: i + 1 for i, (pid, _) in enumerate(dense_list)}
        s_rank = {pid: i + 1 for i, (pid, _) in enumerate(sparse_list)}
        cands = [
            Candidate(
                pid=pid,
                text=payloads[pid].get("text", ""),
                len=int(payloads[pid].get("len", 0)),
                dense=dense2.get(pid),
                bm25=sparse2.get(pid),
                dense_rank=d_rank.get(pid),
                bm25_rank=s_rank.get(pid),
            )
            for pid in union
        ]
        return cands, dense_list, sparse_list, {"batch1_ms": (t1 - t0) * 1000, "batch2_ms": (t2 - t1) * 1000}
