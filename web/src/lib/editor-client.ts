// Browser side of /api/editor/reports (t207). The database decides who is an
// editor; this only asks and checks the shape of the answer.

import { timedFetch } from "./timed-fetch";

export const REPORT_STATUSES = ["open", "seen", "fixed", "rejected"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type HandledStatus = Exclude<ReportStatus, "open">;

export type QueuedReport = {
  id: string;
  questionId: string;
  test: string | null;
  kind: string;
  note: string;
  createdAt: string;
};

export type ReportQueue = { items: QueuedReport[]; more: boolean };

export type EditorResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

const text = (value: unknown) => (typeof value === "string" ? value : "");

function parseQueue(body: unknown): ReportQueue | null {
  const page = body as { items?: unknown; next?: unknown } | null;
  if (!page || !Array.isArray(page.items)) return null;
  const items: QueuedReport[] = [];
  for (const raw of page.items) {
    const row = (raw ?? {}) as Record<string, unknown>;
    if (!text(row.id) || !text(row.questionId)) return null;
    items.push({
      id: text(row.id),
      questionId: text(row.questionId),
      test: text(row.test) || null,
      kind: text(row.kind),
      note: text(row.note),
      createdAt: text(row.createdAt),
    });
  }
  return { items, more: Boolean(page.next) };
}

async function call(
  url: string,
  init: RequestInit,
  fetcher: typeof fetch,
): Promise<EditorResult<unknown>> {
  let response: Response;
  try {
    response = await fetcher(url, { cache: "no-store", ...init });
  } catch {
    return { ok: false, error: "network" };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, value: body };
  const code = (body as { error?: unknown } | null)?.error;
  return { ok: false, error: text(code) || "server_error" };
}

export async function fetchReports(
  status: ReportStatus,
  fetcher: typeof fetch = timedFetch,
): Promise<EditorResult<ReportQueue>> {
  const answer = await call(
    `/api/editor/reports?status=${status}`,
    {},
    fetcher,
  );
  if (!answer.ok) return answer;
  const queue = parseQueue(answer.value);
  return queue
    ? { ok: true, value: queue }
    : { ok: false, error: "server_error" };
}

export async function markReport(
  id: string,
  status: HandledStatus,
  fetcher: typeof fetch = timedFetch,
): Promise<EditorResult<unknown>> {
  return call(
    "/api/editor/reports",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    },
    fetcher,
  );
}
