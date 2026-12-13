"use client";

import examples from "@/data/examples.json";

interface Example {
  q: string;
}

export const EXAMPLES: string[] = (examples.examples as Example[]).map((e) => e.q);

export function ExampleQueries({ onPick, count = 6 }: { onPick: (q: string) => void; count?: number }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Example queries">
      {EXAMPLES.slice(0, count).map((q) => (
        <li key={q}>
          <button
            type="button"
            onClick={() => onPick(q)}
            className="min-h-11 rounded-full border border-line bg-surface px-4 text-left text-[14px] text-ink hover:border-accent"
          >
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}
