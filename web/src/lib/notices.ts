// Notices feed (T-038): decides which notices can be shown, in what order, and
// which ones somebody has to check again. A notice without a usable source or
// date is held back, never guessed at.
import { dayOf, daysUntil } from "./exam-date";
import { dateProblems, type DatedItem } from "./stale-dates";

export type Notice = DatedItem & {
  title: string;
  /** The day the source published it (YYYY-MM-DD). */
  publishedOn: string;
  sourceUrl: string;
};

export type FeedEntry = Notice & {
  /** Last compared with its source too long ago. */
  needsRecheck: boolean;
  /** The announced day is over. */
  past: boolean;
};

export type HeldReason =
  "duplicate-id" | "no-title" | "bad-source" | "bad-date" | "future-date";

export type NoticeFeed = {
  entries: FeedEntry[];
  held: { id: string; reason: HeldReason }[];
};

function holdReason(notice: Notice, now: number): HeldReason | null {
  if (notice.title.trim() === "") return "no-title";
  if (!notice.sourceUrl.startsWith("https://")) return "bad-source";
  if (!URL.canParse(notice.sourceUrl)) return "bad-source";
  const published = dayOf(notice.publishedOn);
  const problems = dateProblems(notice, now);
  if (published === null || problems.includes("bad-date")) return "bad-date";
  if (daysUntil(published, now) > 0 || problems.includes("checked-in-future")) {
    return "future-date";
  }
  return null;
}

/** Open notices first, then past ones; newest publication first in each. */
export function noticeFeed(
  notices: readonly Notice[],
  now: number,
): NoticeFeed {
  const feed: NoticeFeed = { entries: [], held: [] };
  const seen = new Set<string>();

  for (const notice of notices) {
    const reason = seen.has(notice.id)
      ? "duplicate-id"
      : holdReason(notice, now);
    seen.add(notice.id);
    if (reason) {
      feed.held.push({ id: notice.id, reason });
      continue;
    }
    const problems = dateProblems(notice, now);
    feed.entries.push({
      ...notice,
      needsRecheck: problems.includes("stale"),
      past: problems.includes("event-passed"),
    });
  }

  feed.entries.sort(
    (a, b) =>
      Number(a.past) - Number(b.past) ||
      b.publishedOn.localeCompare(a.publishedOn),
  );
  return feed;
}
