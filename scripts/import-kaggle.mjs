// Copies the small result files from downloaded Kaggle notebook outputs into data/, fills the README
// results table from data/metrics.json, then runs the artifact checks.
//
//   1. Download each notebook's output from Kaggle (Output tab → Download) and unzip it anywhere inside
//      kaggle_outputs/ (this folder is git-ignored; big files like .parquet/.npy are simply ignored).
//   2. npm run import:kaggle
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const SRC = "kaggle_outputs";
const TARGETS = {
  "idf.json": "data/idf.json",
  "corpus_stats.json": "data/corpus_stats.json",
  "ranker.json": "data/ranker.json",
  "feature_spec.json": "data/feature_spec.json",
  "metrics.json": "data/metrics.json",
  "examples.json": "data/examples.json",
  "tokenizer_cases.json": "data/fixtures/tokenizer_cases.json",
  "feature_cases.json": "data/fixtures/feature_cases.json",
  "ranker_cases.json": "data/fixtures/ranker_cases.json",
};

if (!existsSync(SRC)) {
  mkdirSync(SRC);
  console.log(`Created ${SRC}/. Unzip the Kaggle notebook outputs into it, then run this again.`);
  process.exit(1);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "ranklens") continue; // a cloned repo copy holds placeholders, never results
      walk(p, out);
    } else if (TARGETS[name]) out.push(p);
  }
  return out;
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const found = {};
for (const p of walk(SRC)) (found[p.split(/[\\/]/).pop()] ??= []).push(p);

// Pick the best candidate when a file appears more than once.
function pick(name, paths) {
  const real = paths.filter((p) => {
    try {
      const j = readJson(p);
      return !j.placeholder && j.status !== "pending" && j.synthetic !== true;
    } catch {
      return false;
    }
  });
  if (!real.length) return null;
  if (name === "metrics.json") {
    // Prefer notebook 06's copy (it has the live section), then the newest.
    real.sort((a, b) => {
      const A = readJson(a), B = readJson(b);
      return (B.live ? 1 : 0) - (A.live ? 1 : 0) || String(B.generated_at).localeCompare(String(A.generated_at));
    });
  }
  return real[0];
}

let copied = 0;
for (const [name, dest] of Object.entries(TARGETS)) {
  const src = found[name] ? pick(name, found[name]) : null;
  if (!src) {
    console.log(`·  ${name.padEnd(22)} not found yet`);
    continue;
  }
  mkdirSync(dest.split("/").slice(0, -1).join("/"), { recursive: true });
  copyFileSync(src, dest);
  copied++;
  console.log(`✓  ${name.padEnd(22)} → ${dest}  (${(statSync(dest).size / 1024).toFixed(1)} KB)`);
}

// ---- README results table ----
const m = readJson("data/metrics.json");
if (m.status === "ready") {
  const by = Object.fromEntries((m.methods ?? []).map((x) => [x.id, x]));
  const f = (v) => (typeof v === "number" ? v.toFixed(3) : "_pending_");
  const row = (label, id) => {
    const x = by[id] ?? {};
    return `| ${label} | ${f(x.recall_100)} | ${f(x.mrr_10)} | ${f(x.ndcg_10)} |`;
  };
  const table = [
    "| Method | Recall@100 | MRR@10 | nDCG@10 |",
    "|---|---|---|---|",
    row("BM25", "bm25"),
    row("Dense (e5-large, ANN)", "dense"),
    row("Hybrid (RRF)", "hybrid"),
    row("**Hybrid + LTR**", "hybrid_ltr"),
    row("Cross-encoder (offline upper bound)", "cross_encoder"),
  ].join("\n");
  const ltrLive = m.live?.modes?.find((x) => x.mode === "hybrid_ltr");
  const ms = (v) => (typeof v === "number" ? Math.round(v) : "_pending_");
  const latency = `Live API latency (notebook 06, warm, cache bypassed): p50 ${ms(ltrLive?.server_p50_ms)} ms, p95 ${ms(ltrLive?.server_p95_ms)} ms.`;

  let readme = readFileSync("README.md", "utf8");
  readme = readme.replace(/\| Method \| Recall@100 \| MRR@10 \| nDCG@10 \|\n\|---\|---\|---\|---\|\n(?:\|.*\|\n?)+/, table + "\n");
  readme = readme.replace(/Live API latency \(notebook 06[^\n]*/, latency);
  readme = readme.replace(/> Numbers appear here after notebooks 01–05 run\. /, "> ");
  try {
    const env = readFileSync(".env.local", "utf8");
    const site = env.match(/^NEXT_PUBLIC_SITE_URL\s*=\s*"?([^"\s#]+)/m)?.[1];
    if (site) readme = readme.replace("[Metrics page](#)", `[Metrics page](${site.replace(/\/$/, "")}/metrics)`);
  } catch {
    /* no .env.local */
  }
  writeFileSync("README.md", readme);
  console.log("\n✓  README results table filled from data/metrics.json");
} else {
  console.log("\n·  data/metrics.json is still the placeholder; README left as is (run notebook 05 first)");
}

console.log(`\n${copied} file(s) imported. Checking artifacts:\n`);
try {
  execFileSync(process.execPath, ["scripts/check-artifacts.mjs"], { stdio: "inherit" });
} catch {
  process.exit(1);
}
