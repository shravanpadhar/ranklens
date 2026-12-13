// Shared tokenizer. MUST match python/ranklens/tokenizer.py exactly (checked by data/fixtures/tokenizer_cases.json).
//
//   normalize: NFKC → lowercase
//   tokens:    every char not in [a-z0-9] → space, split on whitespace
//   drop:      stopwords (data/stopwords.json); tokens of length 1 unless a digit
//   no stemming (v1)
//   index:     FNV-1a 32-bit over the token's UTF-8 bytes → uint32
import stopwordList from "@/data/stopwords.json";

export const STOPWORDS: ReadonlySet<string> = new Set(stopwordList as string[]);

const encoder = new TextEncoder();

export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (const byte of encoder.encode(s)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** NFKC + lowercase, then everything outside [a-z0-9] becomes a space. Collapsed and trimmed. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** All raw tokens (no stopword/length filtering). */
export function rawTokens(text: string): string[] {
  const n = normalizeText(text);
  return n === "" ? [] : n.split(" ");
}

function keep(t: string): boolean {
  if (STOPWORDS.has(t)) return false;
  if (t.length === 1 && !(t >= "0" && t <= "9")) return false;
  return true;
}

/** Index tokens in order, duplicates kept. */
export function tokenize(text: string): string[] {
  return rawTokens(text).filter(keep);
}

export function tokenIndex(token: string): number {
  return fnv1a32(token);
}
