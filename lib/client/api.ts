// Browser-side API helpers (no secrets here).
import type { ApiError, ExplainResponse, Mode, SearchResponse } from "@/lib/types";

export interface ClientError {
  status: number;
  code: string;
  message: string;
  retryAfter?: number;
  requestId?: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ClientError };

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<Result<T>> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const json = (await res.json().catch(() => null)) as T | ApiError | null;
    if (res.ok && json) return { ok: true, data: json as T };
    const e = (json as ApiError | null)?.error;
    return {
      ok: false,
      error: {
        status: res.status,
        code: e?.code ?? "INTERNAL",
        message: e?.message ?? "Something went wrong.",
        retryAfter: e?.retryAfter,
        requestId: e?.requestId ?? res.headers.get("x-request-id") ?? undefined,
      },
    };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { ok: false, error: { status: 0, code: "NETWORK", message: "Network error. Check your connection." } };
  }
}

export function search(q: string, mode: Mode, opts: { k?: number; simulate?: string | null; signal?: AbortSignal } = {}) {
  const qs = opts.simulate ? `?simulate=${encodeURIComponent(opts.simulate)}` : "";
  return post<SearchResponse>(`/api/search${qs}`, { q, mode, k: opts.k ?? 10 }, opts.signal);
}

export function explain(body: { q: string; pid: number; features: Record<string, number>; rank: number; delta: number | null }) {
  return post<ExplainResponse>("/api/explain", body);
}
