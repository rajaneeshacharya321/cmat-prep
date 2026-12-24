// Browser side of the notices routes (T-038). Checks the shape of each answer,
// so a screen only ever sees whole notices.
import type { Notice } from "./notices";
import { timedFetch } from "./timed-fetch";

export type EditorNotice = Notice & { published: boolean };
export type NoticeResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

const isText = (value: unknown): value is string => typeof value === "string";

export function parseNotice(raw: unknown): EditorNotice | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  const { id, title, sourceUrl, publishedOn, checkedOn, eventOn } = row;
  if (
    !isText(id) ||
    !isText(title) ||
    !isText(sourceUrl) ||
    !isText(publishedOn) ||
    !isText(checkedOn)
  ) {
    return null;
  }
  return {
    id,
    title,
    sourceUrl,
    publishedOn,
    checkedOn,
    eventOn: isText(eventOn) ? eventOn : undefined,
    published: row.published === true,
  };
}

async function call(
  url: string,
  body: unknown,
  fetcher: typeof fetch,
): Promise<NoticeResult<unknown>> {
  let response: Response;
  try {
    response = await fetcher(url, {
      cache: "no-store",
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, value: data };
  const code = (data as { error?: unknown } | null)?.error;
  return { ok: false, error: isText(code) ? code : "server_error" };
}

async function list(
  url: string,
  fetcher: typeof fetch,
): Promise<NoticeResult<EditorNotice[]>> {
  const answer = await call(url, undefined, fetcher);
  if (!answer.ok) return answer;
  const rows = Array.isArray(answer.value)
    ? answer.value.map(parseNotice)
    : [null];
  return rows.every((row) => row !== null)
    ? { ok: true, value: rows }
    : { ok: false, error: "server_error" };
}

export const fetchNotices = (fetcher: typeof fetch = timedFetch) =>
  list("/api/notices", fetcher);

export const fetchEditorNotices = (fetcher: typeof fetch = timedFetch) =>
  list("/api/editor/notices", fetcher);

export const saveNotice = (
  notice: Omit<EditorNotice, "id"> & { id?: string },
  fetcher: typeof fetch = timedFetch,
) => call("/api/editor/notices", notice, fetcher);

export const deleteNotice = (id: string, fetcher: typeof fetch = timedFetch) =>
  call("/api/editor/notices", { delete: id }, fetcher);
