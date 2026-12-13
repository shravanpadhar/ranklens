import "server-only";
import { redis } from "@/lib/redis";

export async function cacheGet<T>(key: string): Promise<T | null> {
  const r = redis();
  if (!r) return null;
  try {
    return (await r.get<T>(key)) ?? null;
  } catch (e) {
    console.warn("[ranklens] cache get failed", (e as Error).message);
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    await r.set(key, value, { ex: ttlSeconds });
  } catch (e) {
    console.warn("[ranklens] cache set failed", (e as Error).message);
  }
}
