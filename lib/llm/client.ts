import "server-only";
import { env } from "@/lib/env";
import { cleanOutput, EXPLAIN_SYSTEM } from "./prompts";

// Groq (OpenAI-compatible) → Gemini → caller's template fallback. Never throws.

const TIMEOUT_MS = 8000;

export type Provider = "groq" | "gemini";
export interface LlmResult {
  text: string;
  provider: Provider;
}

class LlmError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfter?: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function log(provider: string, status: number | string, t0: number) {
  // Never log keys or prompts.
  console.info(JSON.stringify({ at: "llm", provider, status, ms: Math.round(performance.now() - t0) }));
}

async function groq(user: string): Promise<string> {
  const { GROQ_API_KEY: key, GROQ_MODEL: model } = env();
  if (!key) throw new LlmError("groq not configured", 0);
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: EXPLAIN_SYSTEM },
        { role: "user", content: user },
      ],
      temperature: 0.2,
      // gpt-oss spends some tokens on (hidden) reasoning, so the budget is above the 200-token answer cap.
      max_completion_tokens: 400,
      ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const ra = Number(res.headers.get("retry-after"));
    throw new LlmError(`groq ${res.status}`, res.status, Number.isFinite(ra) ? ra : undefined);
  }
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = body.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new LlmError("groq empty", 502);
  return text;
}

async function gemini(user: string): Promise<string> {
  const { GEMINI_API_KEY: key, GEMINI_MODEL: model } = env();
  if (!key || !model) throw new LlmError("gemini not configured", 0);
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: EXPLAIN_SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 200 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new LlmError(`gemini ${res.status}`, res.status);
  const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  if (!text.trim()) throw new LlmError("gemini empty", 502);
  return text;
}

/** Returns null when every provider failed (caller uses the template). */
export async function explainWithLlm(user: string): Promise<LlmResult | null> {
  let t0 = performance.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await groq(user);
      log("groq", 200, t0);
      return { text: cleanOutput(text), provider: "groq" };
    } catch (e) {
      const err = e as LlmError;
      log("groq", err.status ?? (e as Error).name, t0);
      if (attempt === 0 && err.status === 429 && err.retryAfter !== undefined && err.retryAfter <= 2) {
        await sleep(err.retryAfter * 1000);
        t0 = performance.now();
        continue;
      }
      break;
    }
  }
  t0 = performance.now();
  try {
    const text = await gemini(user);
    log("gemini", 200, t0);
    return { text: cleanOutput(text), provider: "gemini" };
  } catch (e) {
    log("gemini", (e as LlmError).status ?? (e as Error).name, t0);
  }
  return null;
}

export function llmConfigured() {
  const e = env();
  return { groq: Boolean(e.GROQ_API_KEY), gemini: Boolean(e.GEMINI_API_KEY && e.GEMINI_MODEL) };
}
