"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { search, type ClientError } from "@/lib/client/api";
import { MODES, type Mode, type SearchResponse } from "@/lib/types";
import { ModeToggle } from "./ModeToggle";
import { PipelineTimeline } from "./PipelineTimeline";
import { ResultCard } from "./ResultCard";
import { SearchBar } from "./SearchBar";
import { DegradedNotice, EmptyState, ErrorState, NoResults, RateLimitNotice, SkeletonResults, WakingBanner } from "./states";
import { Accordion } from "./ui";

const MAX_AUTO_RETRY = 3;
const isMode = (m: string | null): m is Mode => !!m && (MODES as readonly string[]).includes(m);

interface Outcome {
  key: string;
  data: SearchResponse | null;
  error: ClientError | null;
}

export function SearchApp() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = params.get("q") ?? "";
  const modeParam = params.get("mode");
  const mode: Mode = isMode(modeParam) ? modeParam : "hybrid_ltr";
  const simulate = params.get("simulate");

  const [nonce, setNonce] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({ key: "", data: null, error: null });

  // Each distinct request has a key; "loading" is derived (no setState inside the effect body).
  const reqKey = `${q}|${mode}|${simulate ?? ""}|${nonce}`;
  const loading = Boolean(q) && outcome.key !== reqKey;

  useEffect(() => {
    if (!q) return;
    const ctl = new AbortController();
    search(q, mode, { simulate, signal: ctl.signal })
      .then((res) =>
        setOutcome((prev) =>
          res.ok
            ? { key: reqKey, data: res.data, error: null }
            : // keep previous results visible on 429
              { key: reqKey, data: res.error.status === 429 ? prev.data : null, error: res.error },
        ),
      )
      .catch(() => {
        /* aborted by a newer request */
      });
    return () => ctl.abort();
  }, [q, mode, simulate, reqKey]);

  const setUrl = useCallback(
    (nq: string, nm: Mode) => {
      const sp = new URLSearchParams();
      if (nq) sp.set("q", nq);
      if (nm !== "hybrid_ltr") sp.set("mode", nm);
      if (simulate) sp.set("simulate", simulate);
      setAttempt(0);
      router.push(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
    },
    [pathname, router, simulate],
  );

  const retry = useCallback(() => {
    setAttempt((a) => a + 1);
    setNonce((n) => n + 1);
  }, []);

  const { data, error } = outcome;
  const current = q && !loading;
  const waking = error && (error.status === 503 || error.status === 504);
  const announce = !current ? "" : error ? error.message : data ? `${data.results.length} results in ${Math.round(data.timings.total_ms)} ms` : "";

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">See how a search engine ranks.</h1>
        <p className="max-w-3xl text-muted">
          Your query goes through embedding, hybrid retrieval (e5 embeddings + BM25), candidate fusion and a LightGBM LambdaMART ranker. Every score and every stage is shown.
        </p>
      </section>

      <section className="space-y-3">
        <SearchBar key={q} initial={q} loading={loading} onSubmit={(nq) => setUrl(nq, mode)} />
        <ModeToggle value={mode} onChange={(m) => setUrl(q, m)} />
      </section>

      <div aria-live="polite" className="sr-only">
        {announce}
      </div>

      {!q && <EmptyState onPick={(nq) => setUrl(nq, mode)} />}

      {q && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className={`space-y-4 lg:order-2 ${!loading && !data ? "hidden" : ""}`}>
            <Accordion summary="Pipeline inspector" defaultOpen className="lg:hidden">
              <PipelineTimeline data={data} loading={loading} />
            </Accordion>
            <aside aria-label="Pipeline inspector" className="hidden lg:sticky lg:top-4 lg:block">
              <div className="rounded-[10px] border border-line bg-surface p-4">
                <PipelineTimeline data={data} loading={loading} />
              </div>
              {data && <p className="mt-2 font-mono text-[12px] text-muted">model {data.modelVersion}</p>}
            </aside>
          </div>

          <section aria-label="Results" className="min-w-0 space-y-3 lg:order-1">
            {current && error?.status === 429 && <RateLimitNotice key={error.requestId} retryAfter={error.retryAfter ?? 30} />}
            {current && waking && <WakingBanner key={`${error?.requestId}-${attempt}`} attempt={attempt} maxAttempts={MAX_AUTO_RETRY} onRetry={retry} />}
            {current && error && !waking && error.status !== 429 && <ErrorState error={error} onRetry={retry} />}
            {data?.degraded && <DegradedNotice kind={data.degraded} />}

            {loading && !data && <SkeletonResults />}
            {loading && data && <p className="text-[14px] text-muted">Updating…</p>}

            {current && data && data.results.length === 0 && <NoResults onPick={(nq) => setUrl(nq, mode)} onDense={() => setUrl(q, "dense")} />}

            {data && data.results.length > 0 && (
              <ol className="space-y-3" aria-label={`${data.results.length} results`}>
                {data.results.map((r) => (
                  <li key={r.pid}>
                    <ResultCard r={r} q={data.query} showDelta={data.mode === "hybrid_ltr" && !data.degraded} />
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
