// Whose work this browser is holding. On a shared computer the sheets, attempt,
// mistakes, exam date and name left by one student must not be shown to the
// next one who signs in, or be sent to their account by the sync.

import { ATTEMPT_KEY } from "./attempt";
import { CANDIDATE_KEY } from "./candidate";
import { SHEETS_KEY } from "./desk";
import { EXAM_DATE_AT_KEY, EXAM_DATE_KEY } from "./exam-date";
import { MISTAKES_DONE_KEY, MISTAKES_KEY } from "./mistake-notebook";
import { STUDY_PROFILE_KEY } from "./study-profile";
import { PLAN_DONE_KEY } from "./study-plan-progress";

export const OWNER_KEY = "cmat-account";

// Unsent answers of timed tests are kept under one key per attempt
// (pending-store.ts, client-queues.ts), so they are found by their start.
export const PERSONAL_PREFIXES = [
  "cmat-unsent:",
  "cmat-queue:",
  "cmat-position:",
  "cmat-attempt-view:v1:",
];

export function removeAttemptCopies(
  storage: Pick<Storage, "removeItem"> &
    Partial<Pick<Storage, "key" | "length">>,
): void {
  const found: string[] = [];
  for (let i = 0; i < (storage.length ?? 0); i++) {
    const key = storage.key?.(i);
    if (key && PERSONAL_PREFIXES.some((start) => key.startsWith(start))) {
      found.push(key);
    }
  }
  // Removed afterwards: removing while counting would skip neighbours.
  for (const key of found) storage.removeItem(key);
}

export const PERSONAL_KEYS = [
  SHEETS_KEY,
  ATTEMPT_KEY,
  EXAM_DATE_KEY,
  EXAM_DATE_AT_KEY,
  MISTAKES_KEY,
  MISTAKES_DONE_KEY,
  CANDIDATE_KEY,
  STUDY_PROFILE_KEY,
  PLAN_DONE_KEY,
];

// Call before anything is sent to the account. Work done as a guest (no owner
// yet) goes to the first account that signs in. Work held for a different
// account is removed: what was synced is still in that account.
export function claimBrowserData(userId: string): void {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner === userId) return;
    if (owner !== null) {
      for (const key of PERSONAL_KEYS) localStorage.removeItem(key);
      removeAttemptCopies(localStorage);
    }
    localStorage.setItem(OWNER_KEY, userId);
    // Screens listening for a change in storage read it again.
    if (owner !== null) window.dispatchEvent(new Event("storage"));
  } catch {
    // Storage is blocked: nothing of anyone's is kept here.
  }
}
