// Tiny tokenizer for the Phase 0 probe only (no stopwords). The real one is lib/retrieval/tokenizer.ts.
export function fnv1a32(s) {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(s)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function fnv1a32Indices(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 || /\d/.test(t))
    .map(fnv1a32);
}
