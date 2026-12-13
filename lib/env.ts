import "server-only";
import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const schema = z.object({
  PINECONE_API_KEY: optional,
  PINECONE_DENSE_HOST: optional,
  PINECONE_SPARSE_HOST: optional,
  PINECONE_EMBED_MODEL: z.string().default("multilingual-e5-large"),
  EMBEDDING_MODE: z.enum(["pinecone", "off"]).catch("pinecone").default("pinecone"),
  GROQ_API_KEY: optional,
  GROQ_MODEL: z.string().default("openai/gpt-oss-20b"),
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: optional,
  UPSTASH_REDIS_REST_URL: optional,
  UPSTASH_REDIS_REST_TOKEN: optional,
  IP_SALT: optional,
  EVAL_TOKEN: optional,
  VERCEL_ENV: optional,
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Parsed server env. Values are read once per function instance. */
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = null;
}

export class MissingEnvError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Missing required environment variables: ${missing.join(", ")}. See .env.example.`);
    this.name = "MissingEnvError";
  }
}

/** Throws a clear error listing every missing variable from `names`. */
export function requireEnv<K extends keyof Env>(...names: K[]): { [P in K]-?: NonNullable<Env[P]> } {
  const e = env();
  const missing = names.filter((n) => e[n] === undefined || e[n] === "");
  if (missing.length) throw new MissingEnvError(missing as string[]);
  return e as unknown as { [P in K]-?: NonNullable<Env[P]> };
}

export const isProduction = () => env().VERCEL_ENV === "production";
