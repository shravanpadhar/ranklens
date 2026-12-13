// Creates the two Pinecone serverless indexes (if missing), prints their hosts, and runs a smoke test.
// No dependencies, plain fetch. Safe to run more than once.
//
//   PowerShell: $env:PINECONE_API_KEY="..."; node scripts/setup-pinecone.mjs
//   (or put PINECONE_API_KEY in .env.local)
//
// Indexes (AWS us-east-1, the region Pinecone's free Starter plan offers and where Vercel iad1 runs):
//   ranklens-dense   1024-d cosine (multilingual-e5-large)
//   ranklens-sparse  sparse, dotproduct (BM25)
import { fnv1a32Indices } from "./lib/mini-tokenizer.mjs";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* optional */
}

const KEY = process.env.PINECONE_API_KEY;
const MODEL = process.env.PINECONE_EMBED_MODEL || "multilingual-e5-large";
const V = "2025-04";
const CONTROL = "https://api.pinecone.io";
const DENSE = "ranklens-dense";
const SPARSE = "ranklens-sparse";
const NS = "probe";

if (!KEY) {
  console.error("Missing PINECONE_API_KEY (set it in .env.local or this terminal).");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, url, body) {
  const t0 = performance.now();
  const res = await fetch(url, {
    method,
    headers: { "Api-Key": KEY, "content-type": "application/json", "X-Pinecone-API-Version": V },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = text;
  }
  const short = url.replace(/^https:\/\/[^/]+/, "");
  console.log(`${method} ${short} -> ${res.status} (${(performance.now() - t0).toFixed(0)} ms)`);
  if (!res.ok && res.status !== 409) console.log("  body:", (typeof json === "string" ? json : JSON.stringify(json)).slice(0, 400));
  return { ok: res.ok, status: res.status, json };
}

async function ensureIndex(body) {
  const got = await api("GET", `${CONTROL}/indexes/${body.name}`);
  if (got.status === 404) {
    const c = await api("POST", `${CONTROL}/indexes`, body);
    if (!c.ok && c.status !== 409) throw new Error(`could not create ${body.name}`);
  }
  for (let i = 0; i < 60; i++) {
    const d = await api("GET", `${CONTROL}/indexes/${body.name}`);
    if (d.ok && d.json.status?.ready) return d.json.host;
    await sleep(3000);
  }
  throw new Error(`${body.name} did not become ready`);
}

function sparse(text) {
  const m = new Map();
  for (const i of fnv1a32Indices(text)) m.set(i, (m.get(i) || 0) + 1);
  const indices = [...m.keys()].sort((a, b) => a - b);
  return { indices, values: indices.map((i) => m.get(i)) };
}

async function embed(texts, inputType) {
  const r = await api("POST", `${CONTROL}/embed`, {
    model: MODEL,
    parameters: { input_type: inputType, truncate: "END" },
    inputs: texts.map((text) => ({ text })),
  });
  if (!r.ok) throw new Error("embedding failed");
  return r.json.data.map((d) => d.values);
}

const spec = { serverless: { cloud: "aws", region: "us-east-1" } };
let pass = true;
let denseHost, sparseHost;
try {
  denseHost = await ensureIndex({ name: DENSE, dimension: 1024, metric: "cosine", vector_type: "dense", spec, deletion_protection: "disabled" });
  sparseHost = await ensureIndex({ name: SPARSE, metric: "dotproduct", vector_type: "sparse", spec, deletion_protection: "disabled" });

  const docs = [
    { id: "1", text: "Canberra is the capital city of Australia." },
    { id: "2", text: "Photosynthesis converts light energy into chemical energy in plants." },
  ];
  const dv = await embed(docs.map((d) => d.text), "passage");
  console.log(`embedding dimension: ${dv[0].length}`);
  const meta = (d) => ({ pid: Number(d.id), text: d.text, len: 5 });
  await api("POST", `https://${denseHost}/vectors/upsert`, { namespace: NS, vectors: docs.map((d, i) => ({ id: d.id, values: dv[i], metadata: meta(d) })) });
  await api("POST", `https://${sparseHost}/vectors/upsert`, { namespace: NS, vectors: docs.map((d) => ({ id: d.id, sparseValues: sparse(d.text), metadata: meta(d) })) });

  const q = "what is the capital of australia";
  const [qv] = await embed([q], "query");
  let dense, sp;
  for (let i = 0; i < 10; i++) {
    await sleep(2000); // upserts become queryable after a few seconds
    dense = await api("POST", `https://${denseHost}/query`, { namespace: NS, vector: qv, topK: 2, includeMetadata: true, filter: { pid: { $in: [1, 2] } } });
    sp = await api("POST", `https://${sparseHost}/query`, { namespace: NS, sparseVector: sparse(q), topK: 2, includeMetadata: true, filter: { pid: { $in: [1, 2] } } });
    if (dense.json.matches?.length && sp.json.matches?.length) break;
  }
  console.log("\nDense results (hosted multilingual-e5-large):");
  for (const m of dense.json.matches ?? []) console.log(`  id=${m.id} score=${m.score.toFixed(4)}  ${m.metadata?.text}`);
  console.log("Sparse results (BM25-style, with $in filter):");
  for (const m of sp.json.matches ?? []) console.log(`  id=${m.id} score=${m.score.toFixed(4)}  ${m.metadata?.text}`);
  if (dense.json.matches?.[0]?.id !== "1") {
    pass = false;
    console.log("❌ Expected the Canberra passage first for the dense query.");
  }
  if (sp.json.matches?.[0]?.id !== "1") {
    pass = false;
    console.log("❌ Expected the Canberra passage first for the sparse query.");
  }
} catch (e) {
  pass = false;
  console.error("Error:", e.message);
} finally {
  if (denseHost) await api("POST", `https://${denseHost}/vectors/delete`, { namespace: NS, deleteAll: true });
  if (sparseHost) await api("POST", `https://${sparseHost}/vectors/delete`, { namespace: NS, deleteAll: true });
}

if (denseHost && sparseHost) {
  console.log("\nPut these in .env.local, in Vercel env vars, and in Kaggle Secrets:");
  console.log(`PINECONE_DENSE_HOST=${denseHost}`);
  console.log(`PINECONE_SPARSE_HOST=${sparseHost}`);
}
console.log(pass ? "\n✅ Pinecone works (indexes, hosted embedding, dense + sparse queries, $in filter)." : "\n⚠️  Something failed. Check the request lines above (status codes and error bodies).");
process.exit(pass ? 0 : 1);
