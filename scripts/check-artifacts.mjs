// Validates the shapes and sizes of data/*.json before commit (no dependencies).
//   node scripts/check-artifacts.mjs
// Placeholders (before the Kaggle notebooks run) pass with a warning.
import { existsSync, readFileSync, statSync } from "node:fs";

const errors = [];
const warns = [];
const MB = 1024 * 1024;

function load(path, maxBytes) {
  if (!existsSync(path)) {
    errors.push(`${path} is missing`);
    return null;
  }
  const size = statSync(path).size;
  if (maxBytes && size > maxBytes) errors.push(`${path} is ${(size / MB).toFixed(2)} MB (max ${(maxBytes / MB).toFixed(1)} MB)`);
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    errors.push(`${path} is not valid JSON: ${e.message}`);
    return null;
  }
}
const check = (cond, msg) => cond || errors.push(msg);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const spec = load("data/feature_spec.json", 64 * 1024);
check(Array.isArray(spec?.feature_names) && spec.feature_names.length === 15, "feature_spec.json: need 15 feature_names");

const stop = load("data/stopwords.json", 64 * 1024);
check(Array.isArray(stop) && stop.every((s) => /^[a-z0-9]+$/.test(s)), "stopwords.json: array of [a-z0-9]+ strings");

const ranker = load("data/ranker.json", 3 * MB);
if (ranker?.placeholder) warns.push("ranker.json is a placeholder (run notebook 05); hybrid_ltr will degrade to hybrid");
else if (ranker) {
  check(JSON.stringify(ranker.feature_names) === JSON.stringify(spec?.feature_names), "ranker.json: feature_names differ from feature_spec.json");
  check(Array.isArray(ranker.tree_info) && ranker.tree_info.length > 0, "ranker.json: no trees");
  check(typeof ranker.version === "string", "ranker.json: version missing");
  const bad = [];
  const walk = (n, d = 0) => {
    if (d > 64) return bad.push("too deep");
    if ("leaf_value" in n) return isNum(n.leaf_value) || bad.push("leaf_value");
    if (n.decision_type !== "<=") bad.push(`decision_type ${n.decision_type}`);
    if (!isNum(n.threshold) || !isNum(n.internal_value)) bad.push("threshold/internal_value");
    walk(n.left_child, d + 1);
    walk(n.right_child, d + 1);
  };
  for (const t of ranker.tree_info ?? []) walk(t.tree_structure);
  check(bad.length === 0, `ranker.json: invalid nodes (${[...new Set(bad)].join(", ")})`);
}

const metrics = load("data/metrics.json", 1 * MB);
if (metrics?.status === "pending") warns.push("metrics.json is a placeholder (run notebooks 01–05)");
else if (metrics) {
  check(metrics.status === "ready", "metrics.json: status must be 'ready'");
  const ids = (metrics.methods ?? []).map((m) => m.id);
  for (const id of ["bm25", "dense", "hybrid", "hybrid_ltr"]) check(ids.includes(id), `metrics.json: methods missing ${id}`);
  for (const m of metrics.methods ?? [])
    for (const k of ["recall_10", "recall_100", "mrr_10", "ndcg_10"]) check(isNum(m[k]) && m[k] >= 0 && m[k] <= 1, `metrics.json: ${m.id}.${k} not in [0,1]`);
  check(Array.isArray(metrics.ann?.rows), "metrics.json: ann.rows missing");
}

const ex = load("data/examples.json", 64 * 1024);
check(Array.isArray(ex?.examples) && ex.examples.length >= 6 && ex.examples.every((e) => typeof e.q === "string"), "examples.json: need ≥ 6 {q}");

const idf = load("data/idf.json", 2 * MB);
if (idf?.placeholder) warns.push("idf.json is a placeholder (run notebook 01); BM25 query terms all weigh 1.0");
else if (idf) {
  check(isNum(idf.N) && idf.N > 0, "idf.json: N must be > 0");
  check(Array.isArray(idf.indices) && Array.isArray(idf.df) && idf.indices.length === idf.df.length, "idf.json: indices/df length mismatch");
}

const tok = load("data/fixtures/tokenizer_cases.json", 1 * MB);
check(Array.isArray(tok?.cases) && tok.cases.length >= 25, "tokenizer_cases.json: need ≥ 25 cases");

const feat = load("data/fixtures/feature_cases.json", 2 * MB);
check(Array.isArray(feat?.cases) && feat.cases.length > 0, "feature_cases.json: no cases");
if (feat?.synthetic) warns.push("feature_cases.json is synthetic (notebook 04 replaces it with real candidate rows)");

if (existsSync("data/fixtures/ranker_cases.json")) {
  const rc = load("data/fixtures/ranker_cases.json", 1 * MB);
  check(Array.isArray(rc?.cases) && rc.cases.every((c) => c.x?.length === 15 && isNum(c.y)), "ranker_cases.json: cases need x[15] and y");
  if (ranker && !ranker.placeholder) check(rc?.model_version === ranker.version, "ranker_cases.json: model_version differs from ranker.json version");
} else if (ranker && !ranker.placeholder) errors.push("ranker.json exists but data/fixtures/ranker_cases.json is missing");

let total = 0;
for (const f of ["ranker.json", "idf.json", "metrics.json", "examples.json", "feature_spec.json", "stopwords.json", "corpus_stats.json", "fixtures/tokenizer_cases.json", "fixtures/feature_cases.json", "fixtures/ranker_cases.json"]) {
  if (existsSync(`data/${f}`)) total += statSync(`data/${f}`).size;
}
check(total < 5 * MB, `data/ is ${(total / MB).toFixed(2)} MB (max 5 MB)`);

for (const w of warns) console.log(`⚠️  ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`❌ ${e}`);
  process.exit(1);
}
console.log(`✅ artifacts ok (${(total / 1024).toFixed(0)} KB in data/)`);
