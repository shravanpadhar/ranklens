"use client";

import { useEffect, useState } from "react";
import { explain } from "@/lib/client/api";
import type { ExplainResponse, SearchResult } from "@/lib/types";
import { Button } from "./ui";

const PROVIDER: Record<ExplainResponse["provider"], string> = { groq: "via Groq", gemini: "via Gemini", fallback: "template (no LLM)" };

export function ExplainButton({ q, r }: { q: string; r: SearchResult }) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [res, setRes] = useState<ExplainResponse | null>(null);
  const [msg, setMsg] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!r.features) {
    return <p className="text-[12px] text-muted">Explanations are available in Hybrid + LTR mode.</p>;
  }

  async function run() {
    setState("loading");
    const out = await explain({ q, pid: r.pid, features: r.features!, rank: r.rank, delta: r.delta });
    if (out.ok) {
      setRes(out.data);
      setState("done");
    } else {
      setMsg(out.error.message);
      if (out.error.retryAfter) setWait(out.error.retryAfter);
      setState("error");
    }
  }

  const disabled = state === "loading" || wait > 0 || Boolean(res?.quotaExhausted);
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="secondary"
        onClick={run}
        disabled={disabled}
        title={res?.quotaExhausted ? "Daily explanation quota used up; showing the template explanation." : undefined}
      >
        {state === "done" ? "Explain again" : "Explain this ranking"}
      </Button>
      <div aria-live="polite" className="text-[14px]">
        {state === "loading" && <div className="skeleton h-4 w-4/5" aria-label="Loading explanation" />}
        {state === "done" && res && (
          <p>
            {res.explanation}{" "}
            <span className="font-mono text-[12px] text-muted">
              {PROVIDER[res.provider]}
              {res.cached ? " · cached" : ""}
            </span>
          </p>
        )}
        {state === "error" && (
          <p className="text-down">
            {msg}
            {wait > 0 ? ` Try again in ${wait}s.` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
