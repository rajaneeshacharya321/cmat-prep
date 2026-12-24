// The browser side of "report this question", over app/api/reports (queue task
// t67). No UI here. fetch is passed in, so it is tested with a fake.

import type { FetchLike } from "./attempt-client";
import type { ReportKind } from "./reports-api";
import { timedFetch } from "./timed-fetch";

export type ReportResult =
  // created is false when an open report only got a new note.
  { ok: true; created: boolean } | { ok: false; error: string };

export async function sendReport(
  report: {
    questionId: string;
    kind: ReportKind;
    note?: string;
    attemptId?: string;
  },
  doFetch: FetchLike = timedFetch,
): Promise<ReportResult> {
  try {
    const res = await doFetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    const body = (await res.json().catch(() => null)) as {
      created?: unknown;
      error?: unknown;
    } | null;
    if (
      (res.status === 200 || res.status === 201) &&
      typeof body?.created === "boolean"
    ) {
      return { ok: true, created: body.created };
    }
    return {
      ok: false,
      error: typeof body?.error === "string" ? body.error : "server_error",
    };
  } catch {
    return { ok: false, error: "network" };
  }
}
