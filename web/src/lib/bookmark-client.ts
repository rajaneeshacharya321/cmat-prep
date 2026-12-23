// The browser side of saved questions, over app/api/bookmarks (queue task t67).
// No UI here. fetch is passed in, so it is tested with a fake.

import type { FetchLike } from "./attempt-client";
import type { BookmarkPage } from "./bookmarks-api";

export type BookmarkResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

const URL_PATH = "/api/bookmarks";
const send: FetchLike = (input, init) => fetch(input, init);

async function call(
  doFetch: FetchLike,
  url: string,
  init?: Parameters<FetchLike>[1],
): Promise<BookmarkResult<unknown>> {
  try {
    const res = await doFetch(url, init);
    const body = await res.json().catch(() => null);
    if (res.status === 200 && typeof body === "object" && body !== null) {
      return { ok: true, value: body };
    }
    const error = (body as { error?: unknown } | null)?.error;
    return {
      ok: false,
      error: typeof error === "string" ? error : "server_error",
    };
  } catch {
    return { ok: false, error: "network" };
  }
}

// Save (on) or remove (off) one question. count is how many are saved now.
export async function toggleBookmark(
  questionId: string,
  on: boolean,
  doFetch: FetchLike = send,
) {
  return (await call(doFetch, URL_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ questionId, on }),
  })) as BookmarkResult<{ bookmarked: boolean; count: number }>;
}

// Newest first. Pass the last page's `next` as before to read on.
export async function loadBookmarks(
  before: string | null = null,
  doFetch: FetchLike = send,
) {
  const query = before === null ? "" : `?before=${encodeURIComponent(before)}`;
  return (await call(
    doFetch,
    URL_PATH + query,
  )) as BookmarkResult<BookmarkPage>;
}
