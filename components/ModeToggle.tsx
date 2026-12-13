"use client";

import { useRef, type KeyboardEvent } from "react";
import { MODE_LABELS, MODES, type Mode } from "@/lib/types";
import { cx } from "./ui";

/** Segmented radio group (role="radiogroup") with roving focus. */
export function ModeToggle({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = MODES.indexOf(value);

  function onKey(e: KeyboardEvent) {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (idx + d + MODES.length) % MODES.length;
    onChange(MODES[next]);
    refs.current[next]?.focus();
  }

  return (
    <div role="radiogroup" aria-label="Retrieval mode" onKeyDown={onKey} className="inline-flex flex-wrap gap-1 rounded-[8px] border border-line bg-surface p-1">
      {MODES.map((m, i) => (
        <button
          key={m}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={m === value}
          tabIndex={m === value ? 0 : -1}
          onClick={() => onChange(m)}
          className={cx(
            "min-h-11 rounded-[6px] px-3 text-[14px]",
            m === value ? "bg-accent font-medium text-surface" : "text-muted hover:text-ink",
          )}
        >
          {MODE_LABELS[m]}
        </button>
      ))}
    </div>
  );
}
