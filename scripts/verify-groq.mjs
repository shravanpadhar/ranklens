// Phase 0 smoke test for the Groq API (no dependencies).
// Reads GROQ_API_KEY / GROQ_MODEL from the environment or .env.local.
//   node scripts/verify-groq.mjs
try {
  process.loadEnvFile(".env.local");
} catch {
  /* optional */
}

const KEY = process.env.GROQ_API_KEY;
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
if (!KEY) {
  console.error("Missing GROQ_API_KEY (set it in .env.local).");
  process.exit(1);
}

const t0 = performance.now();
const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
  body: JSON.stringify({
    model: MODEL,
    messages: [{ role: "user", content: "Reply with exactly: pong" }],
    temperature: 0,
    max_completion_tokens: 50,
    reasoning_effort: "low",
  }),
});
const ms = (performance.now() - t0).toFixed(0);
const body = await res.json().catch(() => ({}));

console.log(`POST chat/completions -> ${res.status} in ${ms} ms (model ${MODEL})`);
for (const [k, v] of res.headers) {
  if (k.startsWith("x-ratelimit") || k === "retry-after") console.log(`  ${k}: ${v}`);
}
if (res.ok) {
  console.log("  reply:", JSON.stringify(body.choices?.[0]?.message?.content));
  console.log("\n✅ Groq works.");
} else {
  console.log("  error:", JSON.stringify(body.error ?? body).slice(0, 400));
  console.log("\n❌ Groq call failed.");
  process.exit(1);
}
