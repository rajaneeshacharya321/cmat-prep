// A student's own question reports (BACKLOG T-034, t401): the server side of
// GET /api/reports and its browser side. The database function returns only the
// caller's rows (20261224001400_my_question_reports.sql).

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";
import { timedFetch } from "./timed-fetch";

export const myReportsLimiter = createLimiter(30, 60_000);

const KINDS = ["wrong_answer", "typo", "unclear", "other"] as const;
const STATUSES = ["open", "seen", "fixed", "rejected"] as const;

export type MyReport = {
  id: string;
  kind: (typeof KINDS)[number];
  note: string | null;
  status: (typeof STATUSES)[number];
  createdAt: string;
  handledAt: string | null;
  stem: string | null;
};

export const KIND_TEXT: Record<MyReport["kind"], string> = {
  wrong_answer: "Wrong answer",
  typo: "Typo",
  unclear: "Unclear question",
  other: "Something else",
};

export const STATUS_TEXT: Record<MyReport["status"], string> = {
  open: "Not looked at yet",
  seen: "Seen by an editor",
  fixed: "Fixed",
  rejected: "No change made",
};

const text = (value: unknown) => typeof value === "string";
const textOrNull = (value: unknown) => value === null || text(value);

// Only the listed fields, or null when the answer is anything else. Written by
// hand so the screen does not load the validation library for seven fields.
export function parseMyReports(body: unknown): MyReport[] | null {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const out: MyReport[] = [];
  for (const item of items) {
    const r = (item ?? {}) as Record<string, unknown>;
    if (
      !text(r.id) ||
      !(KINDS as readonly unknown[]).includes(r.kind) ||
      !(STATUSES as readonly unknown[]).includes(r.status) ||
      !textOrNull(r.note) ||
      !text(r.createdAt) ||
      !textOrNull(r.handledAt) ||
      !textOrNull(r.stem)
    ) {
      return null;
    }
    const { id, kind, note, status, createdAt, handledAt, stem } =
      r as MyReport;
    out.push({ id, kind, note, status, createdAt, handledAt, stem });
  }
  return out;
}

export async function listMyReports(
  supabase: SupabaseClient,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("list_my_question_reports");
  if (error) {
    const signedOut =
      error.code === "42501" ||
      /permission denied|not_signed_in/i.test(error.message ?? "");
    return signedOut
      ? { status: 401, body: { error: "not_signed_in" } }
      : { status: 502, body: { error: "server_error" } };
  }
  const items = parseMyReports(data);
  return items === null
    ? { status: 502, body: { error: "server_error" } }
    : { status: 200, body: { items } };
}

// null when the list cannot be shown (signed out, accounts off, offline).
export async function fetchMyReports(
  fetcher: typeof fetch = timedFetch,
): Promise<MyReport[] | null> {
  try {
    const response = await fetcher("/api/reports", { cache: "no-store" });
    if (!response.ok) return null;
    return parseMyReports(await response.json());
  } catch {
    return null;
  }
}
