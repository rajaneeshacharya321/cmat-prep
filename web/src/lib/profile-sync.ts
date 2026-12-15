// Deciding which copy of the exam date wins when this browser and the account
// both have one (T-131). Pure; the Supabase calls are in profile-sync-client.ts.

// at is when the date was last changed, in milliseconds; 0 means unknown.
export type ExamDateState = { date: string | null; at: number };

export type ExamDateMove =
  | { action: "none" }
  | { action: "pull"; date: string | null; at: number }
  | { action: "push"; date: string | null; at: number };

// remote is null when the account has no row yet. The newer change wins, and a
// date that was never stamped counts as the oldest, so an account's own choice
// is not overwritten by a stale one left in the browser.
export function resolveExamDate(
  local: ExamDateState,
  remote: ExamDateState | null,
  now: number,
): ExamDateMove {
  if (remote === null) {
    if (local.date === null && local.at === 0) return { action: "none" };
    return { action: "push", date: local.date, at: local.at || now };
  }
  if (remote.at > local.at) {
    return { action: "pull", date: remote.date, at: remote.at };
  }
  if (local.at > remote.at) {
    return { action: "push", date: local.date, at: local.at };
  }
  return { action: "none" };
}
