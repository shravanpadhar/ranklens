import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

export const DENSE = "https://dense.pinecone.test";
export const SPARSE = "https://sparse.pinecone.test";
export const EMBED = "https://api.pinecone.io/embed";

export function setBaseEnv(extra: Record<string, string> = {}) {
  const base: Record<string, string> = {
    PINECONE_API_KEY: "pc-key",
    PINECONE_DENSE_HOST: "dense.pinecone.test",
    PINECONE_SPARSE_HOST: "sparse.pinecone.test",
    EMBEDDING_MODE: "pinecone",
    IP_SALT: "salt",
    EVAL_TOKEN: "eval-secret",
    VERCEL_ENV: "preview",
    ...extra,
  };
  for (const k of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "GROQ_API_KEY", "GEMINI_API_KEY", "GEMINI_MODEL"]) delete process.env[k];
  Object.assign(process.env, base);
}

export const passages: Record<number, string> = {
  1: "Canberra is the capital of Australia.",
  2: "Sydney is the largest city in Australia.",
  3: "The capital city of Australia was chosen in 1908.",
  4: "Photosynthesis happens in plants.",
};

const m = (id: number, score: number) => ({ id: String(id), score, metadata: { pid: id, text: passages[id], len: 5 } });

type QueryBody = { filter?: { pid: { $in: number[] } } };

export const pineconeHandlers = [
  http.post(EMBED, () => HttpResponse.json({ data: [{ values: new Array(1024).fill(0.01) }] })),
  http.post(`${DENSE}/query`, async ({ request }) => {
    const body = (await request.json()) as QueryBody;
    if (body.filter) {
      const ids = body.filter.pid.$in;
      const all = [m(2, 0.71), m(1, 0.7), m(3, 0.55), m(4, 0.1)];
      return HttpResponse.json({ matches: all.filter((x) => ids.includes(Number(x.id))) });
    }
    return HttpResponse.json({ matches: [m(2, 0.71), m(1, 0.7), m(4, 0.1)] });
  }),
  http.post(`${SPARSE}/query`, async () => HttpResponse.json({ matches: [m(1, 9.5), m(3, 7.2)] })),
  http.get(`${DENSE}/vectors/fetch`, ({ request }) => {
    const ids = new URL(request.url).searchParams.getAll("ids").map(Number);
    const vectors = Object.fromEntries(ids.filter((i) => passages[i]).map((i) => [String(i), { id: String(i), metadata: { text: passages[i], len: 5 } }]));
    return HttpResponse.json({ vectors });
  }),
  http.post(`${DENSE}/describe_index_stats`, () => HttpResponse.json({ totalVectorCount: 4 })),
  http.post(`${SPARSE}/describe_index_stats`, () => HttpResponse.json({ totalVectorCount: 4 })),
];

export const server = setupServer(...pineconeHandlers);

export function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
