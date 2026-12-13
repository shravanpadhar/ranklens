import "server-only";
import { Redis } from "@upstash/redis";
import { env } from "@/lib/env";

let client: Redis | null | undefined;
let warned = false;

/** Upstash client, or null when not configured (local dev → rate limit and cache become no-ops). */
export function redis(): Redis | null {
  if (client !== undefined) return client;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = env();
  if (!url || !token) {
    if (!warned) console.warn("[ranklens] Upstash not configured: rate limiting and caching are disabled.");
    warned = true;
    client = null;
  } else {
    client = new Redis({ url, token });
  }
  return client;
}

/** For tests only. */
export function setRedisForTests(r: Redis | null | undefined) {
  client = r;
}
