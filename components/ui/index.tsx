import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] px-4 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-accent text-surface hover:opacity-90",
        variant === "secondary" && "border border-line bg-surface text-ink hover:border-accent",
        variant === "ghost" && "text-muted hover:bg-surface hover:text-ink",
        className,
      )}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cx("rounded-[10px] border border-line bg-surface", className)} />;
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "dense" | "sparse" | "accent" | "up" | "down" | "warn"; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[12px] leading-5 whitespace-nowrap",
        tone === "neutral" && "border-line text-muted",
        tone === "dense" && "border-dense/40 text-dense",
        tone === "sparse" && "border-sparse/40 text-sparse",
        tone === "accent" && "border-accent/40 text-accent",
        tone === "up" && "border-up/40 text-up",
        tone === "down" && "border-down/40 text-down",
        tone === "warn" && "border-warn-ink/30 bg-warn-bg text-warn-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Native <details> accordion: keyboard and screen-reader friendly with no JS. */
export function Accordion({ summary, children, defaultOpen, className }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  return (
    <details open={defaultOpen} className={cx("group rounded-[10px] border border-line bg-surface", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[14px] font-medium [&::-webkit-details-marker]:hidden">
        {summary}
        <span aria-hidden className="text-muted transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="border-t border-line px-4 py-3">{children}</div>
    </details>
  );
}

/** Simple tooltip via title + visually hidden description for screen readers. */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span title={label} className="inline-flex">
      {children}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export const fmt = (v: number | null | undefined, d = 3) => (v === null || v === undefined ? "–" : v.toFixed(d));
