// Safe query-term highlighting: returns plain segments that React renders as text nodes
// (never HTML strings, never dangerouslySetInnerHTML).
import { normalizeText, tokenize } from "@/lib/retrieval/tokenizer";

export interface Segment {
  text: string;
  match: boolean;
}

const WORD = /[\p{L}\p{N}]+/gu;

export function highlight(text: string, query: string): Segment[] {
  const terms = new Set(tokenize(query));
  if (!text) return [];
  if (terms.size === 0) return [{ text, match: false }];

  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const start = m.index ?? 0;
    const word = m[0];
    const hit = normalizeText(word)
      .split(" ")
      .some((t) => terms.has(t));
    if (!hit) continue;
    if (start > last) out.push({ text: text.slice(last, start), match: false });
    out.push({ text: word, match: true });
    last = start + word.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), match: false });
  // merge adjacent non-matches
  return out.reduce<Segment[]>((acc, s) => {
    const prev = acc[acc.length - 1];
    if (prev && !prev.match && !s.match) prev.text += s.text;
    else acc.push({ ...s });
    return acc;
  }, []);
}
