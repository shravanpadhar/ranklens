import { fmt } from "./ui";

/** Signed horizontal bars of approximate (Saabas) feature contributions. */
export function FeatureContributions({ items }: { items: { feature: string; value: number }[] }) {
  if (!items.length) return <p className="text-[14px] text-muted">No contributions available for this mode.</p>;
  const max = Math.max(...items.map((c) => Math.abs(c.value))) || 1;
  return (
    <figure>
      <figcaption className="mb-2 text-[12px] text-muted">Approximate feature contributions to the LTR score (Saabas path method)</figcaption>
      <ul className="space-y-1.5">
        {items.map((c) => {
          const pct = (Math.abs(c.value) / max) * 50;
          const pos = c.value >= 0;
          return (
            <li key={c.feature} className="grid grid-cols-[minmax(7rem,9rem)_1fr_4.5rem] items-center gap-2 text-[12px]">
              <span className="truncate font-mono">{c.feature}</span>
              <span className="relative h-2.5 rounded bg-bg" aria-hidden>
                <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
                <span
                  className="absolute inset-y-0 rounded"
                  style={{
                    background: pos ? "var(--up)" : "var(--down)",
                    left: pos ? "50%" : `${50 - pct}%`,
                    width: `${pct}%`,
                  }}
                />
              </span>
              <span className={`text-right font-mono ${pos ? "text-up" : "text-down"}`}>
                {pos ? "↑ +" : "↓ "}
                {fmt(c.value)}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
