import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import type { ApiError, ErrorCode } from "@/lib/types";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  RATE_LIMITED: 429,
  INDEX_UNAVAILABLE: 503,
  UPSTREAM_TIMEOUT: 504,
  INTERNAL: 500,
};

export function errorResponse(code: ErrorCode, message: string, requestId: string, retryAfter?: number) {
  const body: ApiError = { error: { code, message, requestId, ...(retryAfter !== undefined ? { retryAfter } : {}) } };
  const headers: Record<string, string> = { "x-request-id": requestId, "cache-control": "no-store" };
  if (retryAfter !== undefined) headers["retry-after"] = String(retryAfter);
  return NextResponse.json(body, { status: STATUS[code], headers });
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function ipHash(req: Request): string {
  return sha256(clientIp(req) + (env().IP_SALT ?? "dev-salt")).slice(0, 32);
}

/** Constant-time check of the `x-eval-token` header (notebook 06 only). */
export function hasValidEvalToken(req: Request): boolean {
  const expected = env().EVAL_TOKEN;
  const got = req.headers.get("x-eval-token");
  if (!expected || !got) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(got).digest();
  return timingSafeEqual(a, b);
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 20_000) throw new Error("body too large");
  return JSON.parse(text);
}
