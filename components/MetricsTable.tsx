import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  numeric?: boolean;
}

/** Accessible table in its own horizontal scroll wrapper, with a caption. */
export function MetricsTable<T>({ caption, columns, rows, highlight }: { caption: string; columns: Column<T>[]; rows: T[]; highlight?: (row: T) => boolean }) {
  return (
    <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
      <table className="w-full min-w-[520px] border-collapse text-[14px]">
        <caption className="px-4 pt-3 text-left text-[14px] text-muted">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-4 py-2 font-medium ${c.numeric ? "text-right" : "text-left"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`border-b border-line last:border-0 ${highlight?.(r) ? "bg-accent/5 font-medium" : ""}`}>
              {columns.map((c, j) => {
                const Cell = j === 0 ? "th" : "td";
                return (
                  <Cell key={c.key} scope={j === 0 ? "row" : undefined} className={`px-4 py-2 ${c.numeric ? "text-right font-mono" : "text-left"} ${j === 0 ? "font-normal" : ""}`}>
                    {c.render(r)}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const n3 = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(3));
export const n0 = (v: number | null | undefined) => (v === null || v === undefined ? "–" : Math.round(v).toLocaleString("en-US"));
export const n1 = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(1));
