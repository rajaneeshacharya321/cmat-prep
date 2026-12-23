// A student's consent decisions (queue task t68, docs/BACKEND-CONSENTS.md).
// Plain functions over a Supabase client, like bookmarks-api.ts. The database
// does the real work (record_consent and my_consents in
// 20261220001100_consents.sql); the parsers keep only the listed fields.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";
import { hasNul } from "./route-input";

const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

export const CONSENT_KINDS = [
  "terms",
  "privacy",
  "analytics",
  "email",
] as const;

// {"kind": "terms", "version": "2026-12-01", "accepted": true}
const decisionSchema = z.object({
  kind: z.enum(CONSENT_KINDS),
  version: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .refine((text) => !hasNul(text)),
  accepted: z.boolean(),
});

const rowSchema = z.object({
  kind: z.enum(CONSENT_KINDS),
  version: z.string(),
  accepted: z.boolean(),
  at: z.string(),
});
const savedSchema = rowSchema.extend({ recorded: z.boolean() });
const listSchema = z.array(rowSchema).max(CONSENT_KINDS.length);

function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("limit_reached")) return reply(409, "limit_reached");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  return reply(502, "server_error");
}

export async function recordConsent(
  supabase: SupabaseClient,
  body: unknown,
): Promise<ApiResult> {
  const decision = decisionSchema.safeParse(body);
  if (!decision.success) return reply(400, "bad_input");
  const { data, error } = await supabase.rpc("record_consent", {
    p_kind: decision.data.kind,
    p_version: decision.data.version,
    p_accepted: decision.data.accepted,
  });
  if (error) return fault(error);
  const parsed = savedSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

export async function listConsents(
  supabase: SupabaseClient,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("my_consents");
  if (error) return fault(error);
  const parsed = listSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: { items: parsed.data } }
    : reply(502, "server_error");
}

// In memory and best effort, per address, like the other limits.
export const consentListLimiter = createLimiter(60, 60_000);
export const CONSENT_MAX_BYTES = 1024;
export const consentWriteGuard = {
  limiter: createLimiter(30, 60_000),
  maxBytes: CONSENT_MAX_BYTES,
};
