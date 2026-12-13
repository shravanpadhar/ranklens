"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

export function SearchBar({ initial, loading, onSubmit }: { initial: string; loading: boolean; onSubmit: (q: string) => void }) {
  // The parent remounts this component (key={initial}) when the URL query changes.
  const [q, setQ] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);

  // "/" focuses the search box (unless typing somewhere already).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form
      role="search"
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) onSubmit(q.trim());
      }}
    >
      <label htmlFor="q" className="sr-only">
        Search query
      </label>
      <input
        ref={ref}
        id="q"
        name="q"
        type="search"
        value={q}
        maxLength={256}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Ask a question, e.g. how long to boil an egg   ( / to focus )"
        autoComplete="off"
        className="min-h-12 w-full min-w-0 rounded-[8px] border border-line bg-surface px-4 text-[16px] placeholder:text-muted focus:border-accent"
      />
      <Button type="submit" disabled={!q.trim() || loading} aria-busy={loading} className="min-h-12 shrink-0 px-5">
        {loading ? (
          <>
            <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Searching…
          </>
        ) : (
          "Search"
        )}
      </Button>
    </form>
  );
}
