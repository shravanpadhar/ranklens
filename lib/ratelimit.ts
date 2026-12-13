import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "@/lib/redis";

type Bucket = "search" | "explain" | "health";

const LIMITS: Record<Bucket, [number, `${number} m`]> = {
  search: [30, "1 m"],
  explain: [5, "1 m"],
  health: [6, "1 m"],
};

const limiters = new Map<Bucket, Ratelimit>();

export interface LimitResult {
  ok: boolean;
  retryAfter: number;
}

export async function rateLimit(bucket: Bucket, id: string): Promise<LimitResult> {
  const r = redis();
  if (!r) return { ok: true, retryAfter: 0 };
  let rl = limiters.get(bucket);
  if (!rl) {
    const [n, w] = LIMITS[bucket];
    rl = new Ratelimit({ redis: r, limiter: Ratelimit.slidingWindow(n, w), prefix: `rl:${bucket}`, analytics: false });
    limiters.set(bucket, rl);
  }
  try {
    const res = await rl.limit(id);
    return { ok: res.success, retryAfter: Math.max(1, Math.ceil((res.reset - Date.now()) / 1000)) };
  } catch (e) {
    // Fail open: a Redis hiccup must not take search down.
    console.warn("[ranklens] ratelimit error", (e as Error).message);
    return { ok: true, retryAfter: 0 };
  }
}

const DAILY_EXPLAIN_CAP = 800;

/** Global daily LLM counter. Returns true while under the cap (and counts this call). */
export async function takeExplainQuota(): Promise<boolean> {
  const r = redis();
  if (!r) return true;
  const key = `quota:explain:${new Date().toISOString().slice(0, 10)}`;
  try {
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, 26 * 3600);
    return n <= DAILY_EXPLAIN_CAP;
  } catch {
    return true;
  }
}
