// Browser side of GET /api/bookmarks/texts, checked with the server's parser.

import { parseSavedQuestions, type SavedQuestion } from "./saved-questions-api";
import { timedFetch } from "./timed-fetch";

// Null when the texts could not be read: the ids are still shown.
export async function fetchSavedQuestions(
  ids: readonly string[],
  fetcher: typeof fetch = timedFetch,
): Promise<SavedQuestion[] | null> {
  if (ids.length === 0) return [];
  const query = new URLSearchParams(ids.map((id) => ["id", id]));
  try {
    const response = await fetcher(`/api/bookmarks/texts?${query}`, {
      cache: "no-store",
    });
    return response.ok ? parseSavedQuestions(await response.json()) : null;
  } catch {
    return null;
  }
}
