"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { search, type ClientError } from "@/lib/client/api";
import { MODE_LABELS, MODES, type Mode, type SearchResponse } from "@/lib/types";
import { ExampleQueries } from "./ExampleQueries";
import { ResultCard } from "./ResultCard";
import { SearchBar } from "./SearchBar";
import { ErrorState, SkeletonResults } from "./states";
import { Badge } from "./ui";
import { Tabs } from "./ui/Tabs";

type Col = { data?: SearchResponse; error?: ClientError };

export function CompareColumns() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = params.get("q") ?? "";
  const simulate = params.get("simulate");
  const [nonce, setNonce] = useState(0);
  const [tab, setTab] = useState<string>("hybrid_ltr");
  const [state, setState] = useState<{ key: string; cols: Partial<Record<Mode, Col>> }>({ key: "", cols: {} });

  const reqKey = `${q}|${simulate ?? ""}|${nonce}`;
  const loading = Boolean(q) && state.key !== reqKey;
  const cols = state.cols;

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    Promise.all(MODES.map(async (m) => [m, await search(q, m, { simulate })] as const)).then((all) => {
      if (cancelled) return;
      const next: Partial<Record<Mode, Col>> = {};
      for (const [m, r] of all) next[m] = r.ok ? { data: r.data } : { error: r.error };
      setState({ key: reqKey, cols: next });
    });
    return () => {
      cancelled = true;
    };
  }, [q, simulate, reqKey]);

  const go = (nq: string) => router.push(`${pathname}?q=${encodeURIComponent(nq)}`, { scroll: false });
  const ltrIds = new Set(cols.hybrid_ltr?.data?.results.map((r) => r.pid) ?? []);

  const column = (m: Mode) => {
    const c = cols[m];
    const overlap = c?.data ? c.data.results.filter((r) => ltrIds.has(r.pid)).length : 0;
    return (
      <div className="min-w-0 space-y-3">
        {loading && <SkeletonResults n={3} />}
        {!loading && c?.data && (
          <p className="font-mono text-[12px] text-muted">
            {c.data.timings.total_ms.toFixed(0)} ms
            {m !== "hybrid_ltr" && ltrIds.size > 0 && ` · overlap with LTR: ${overlap}/${c.data.results.length}`}
          </p>
        )}
        {!loading && c?.error && <ErrorState error={c.error} onRetry={() => setNonce((n) => n + 1)} />}
        {!loading && c?.data && c.data.results.length === 0 && <p className="text-[14px] text-muted">No passages matched.</p>}
        {!loading && c?.data && (
          <ol className="space-y-2">
            {c.data.results.map((r) => (
              <li key={r.pid} className="space-y-1">
                {m !== "hybrid_ltr" && ltrIds.has(r.pid) && <Badge tone="accent">also in LTR top {ltrIds.size}</Badge>}
                <ResultCard r={r} q={q} showDelta={m === "hybrid_ltr" && !c.data!.degraded} compact />
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="text-[28px] font-semibold tracking-tight">Compare retrieval modes</h1>
        <p className="text-muted">One query, four modes side by side. Passages that also appear in the LTR top 10 are tagged.</p>
      </section>
      <SearchBar key={q} initial={q} loading={loading} onSubmit={go} />
      {!q && <ExampleQueries onPick={go} />}
      {q && (
        <>
          <div className="md:hidden">
            <Tabs label="Retrieval modes" value={tab} onChange={setTab} items={MODES.map((m) => ({ id: m, label: MODE_LABELS[m], panel: column(m) }))} />
          </div>
          <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
            {MODES.map((m) => (
              <section key={m} aria-labelledby={`h-${m}`} className="min-w-0 space-y-2">
                <h2 id={`h-${m}`} className="text-[16px] font-semibold">
                  {MODE_LABELS[m]}
                </h2>
                {column(m)}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
