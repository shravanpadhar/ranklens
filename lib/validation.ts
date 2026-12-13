import { z } from "zod";
import { FEATURE_NAMES } from "@/lib/ranking/features";
import { MODES } from "@/lib/types";

export const searchSchema = z.object({
  q: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1, "Query is empty").max(256, "Query is longer than 256 characters")),
  mode: z.enum(MODES).default("hybrid_ltr"),
  k: z.number().int().min(1).max(50).default(10),
  debug: z.boolean().optional(),
});
export type SearchRequest = z.infer<typeof searchSchema>;

export const explainSchema = z.object({
  q: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(256)),
  pid: z.number().int().nonnegative().max(2 ** 31),
  // All 15 features are required (zod 4 enum-keyed records are exhaustive); unknown keys are rejected.
  features: z.strictObject(Object.fromEntries(FEATURE_NAMES.map((n) => [n, z.number().finite()])) as Record<
    (typeof FEATURE_NAMES)[number],
    z.ZodNumber
  >),
  rank: z.number().int().min(1).max(200),
  delta: z.number().int().min(-200).max(200).nullable(),
});
export type ExplainRequest = z.infer<typeof explainSchema>;

export function zodMessage(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}
