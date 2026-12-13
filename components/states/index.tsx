"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ClientError } from "@/lib/client/api";
import { ExampleQueries } from "../ExampleQueries";
import { Button, Card } from "../ui";

export function EmptyState({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="space-y-4">
      <p className="text-muted">
        Pick an example or type your own question. Each result shows its dense, BM25, fusion and ranker scores, and how far the learned ranker moved it.{" "}
        <Link href="/metrics" className="text-accent underline underline-offset-2">
          See the offline metrics
        </Link>
        .
      </p>
      <ExampleQueries onPick={onPick} />
    </div>
  );
}

export function NoResults({ onPick, onDense }: { onPick: (q: string) => void; onDense: () => void }) {
  return (
    <Card className="space-y-3 p-5">
      <p className="font-medium">No passages matched.</p>
      <ul className="list-disc space-y-1 pl-5 text-[14px] text-muted">
        <li>Try fewer or more common words.</li>
        <li>
          Switch to{" "}
          <button type="button" onClick={onDense} className="text-accent underline underline-offset-2">
            Dense mode
          </button>{" "}
          to match by meaning instead of exact words.
        </li>
        <li>Or try an example:</li>
      </ul>
      <ExampleQueries onPick={onPick} count={3} />
    </Card>
  );
}

export function SkeletonResults({ n = 5 }: { n?: number }) {
  return (
    <ul className="space-y-3" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <li key={i}>
          <Card className="space-y-3 p-4">
            <div className="skeleton h-5 w-24" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6" />
            <div className="skeleton h-4 w-1/2" />
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** Counts down once per second; parents remount (key) to restart. onDone fires from the timer callback. */
function useCountdown(seconds: number, onDone?: () => void) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => {
      setLeft(left - 1);
      if (left - 1 === 0) onDone?.();
    }, 1000);
    return () => clearTimeout(t);
  }, [left, onDone]);
  return left;
}

export function RateLimitNotice({ retryAfter }: { retryAfter: number }) {
  const left = useCountdown(retryAfter);
  return (
    <div role="status" className="rounded-[10px] border border-warn-ink/30 bg-warn-bg px-4 py-3 text-[14px] text-warn-ink">
      {left > 0 ? `You're searching fast. You can search again in ${left}s.` : "You can search again now."} Previous results stay below.
    </div>
  );
}

export function WakingBanner({ attempt, maxAttempts, onRetry }: { attempt: number; maxAttempts: number; onRetry: () => void }) {
  const auto = attempt < maxAttempts;
  const left = useCountdown(auto ? 20 : 0, onRetry);
  return (
    <div role="alert" className="space-y-3 rounded-[10px] border border-warn-ink/30 bg-warn-bg px-4 py-4 text-warn-ink">
      <p className="font-medium">The search index is waking up (free tier).</p>
      <p className="text-[14px]">
        The free search index is busy or waking up. {auto ? `Retrying automatically in ${left}s (attempt ${attempt + 1} of ${maxAttempts}).` : "Automatic retries are used up."}
      </p>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Retry now
      </Button>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ClientError; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-3 rounded-[10px] border border-down/40 bg-surface px-4 py-4">
      <p className="font-medium">{error.message}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={onRetry}>
          Retry
        </Button>
        {error.requestId && <span className="font-mono text-[12px] text-muted">request id {error.requestId}</span>}
      </div>
    </div>
  );
}

export function DegradedNotice({ kind }: { kind: "ranker" | "dense" }) {
  return (
    <p role="status" className="rounded-[8px] border border-warn-ink/30 bg-warn-bg px-3 py-2 text-[14px] text-warn-ink">
      {kind === "ranker" ? "Ranker unavailable, showing hybrid results." : "Semantic search is unavailable, showing keyword (BM25) results."}
    </p>
  );
}
