// The browser side of "download my data" and "delete my data" (queue task t64),
// over app/api/account. No UI here. fetch and storage are passed in, so both are
// tested with fakes.

import { CLOSE_CONFIRMATION, DELETE_CONFIRMATION } from "./account-words";
import { ATTEMPT_KEY } from "./attempt";
import type { FetchLike } from "./attempt-client";
import { OWNER_KEY, removeAttemptCopies } from "./browser-owner";
import { SHEETS_KEY } from "./desk";
import { EXAM_DATE_AT_KEY, EXAM_DATE_KEY } from "./exam-date";
import { STUDY_PROFILE_KEY } from "./study-profile";
import { PLAN_DONE_KEY } from "./study-plan-progress";
import { MISTAKES_DONE_KEY, MISTAKES_KEY } from "./mistake-notebook";
import { timedFetch } from "./timed-fetch";

// What the server's delete cannot reach. Left alone on purpose: settings, and
// the name typed on the question paper (cmat-candidate), which is never sent.
export const LOCAL_DATA_KEYS = [
  SHEETS_KEY,
  ATTEMPT_KEY,
  EXAM_DATE_KEY,
  EXAM_DATE_AT_KEY,
  MISTAKES_KEY,
  MISTAKES_DONE_KEY,
  STUDY_PROFILE_KEY,
  PLAN_DONE_KEY,
  OWNER_KEY,
];

export type AccountResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

async function call(
  doFetch: FetchLike,
  url: string,
  init?: Parameters<FetchLike>[1],
): Promise<AccountResult<unknown>> {
  try {
    const res = await doFetch(url, init);
    // Not JSON (an HTML error page) is a server fault, not a lost connection.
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

// The text to save as a file.
export async function downloadMyData(
  doFetch: FetchLike = timedFetch,
): Promise<AccountResult<string>> {
  const res = await call(doFetch, "/api/account/export");
  return res.ok ? { ok: true, value: JSON.stringify(res.value, null, 2) } : res;
}

// The browser copy is cleared only after the server says the delete happened.
export async function deleteMyAccountData(
  doFetch: FetchLike = timedFetch,
  storage: () => Pick<Storage, "removeItem"> = () => window.localStorage,
): Promise<AccountResult<null>> {
  const res = await call(doFetch, "/api/account/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: DELETE_CONFIRMATION }),
  });
  if (!res.ok) return res;
  clearLocalData(storage);
  return { ok: true, value: null };
}

// Closes the account itself (T-219); the server also ends the session.
export async function closeAccount(
  doFetch: FetchLike = timedFetch,
  storage: () => Pick<Storage, "removeItem"> = () => window.localStorage,
): Promise<AccountResult<null>> {
  const res = await call(doFetch, "/api/account/close", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: CLOSE_CONFIRMATION }),
  });
  if (!res.ok) return res;
  clearLocalData(storage);
  return { ok: true, value: null };
}

function clearLocalData(storage: () => Pick<Storage, "removeItem">): void {
  try {
    removeAttemptCopies(storage());
  } catch {
    // Storage is blocked: there is nothing kept here to clear.
  }
  for (const key of LOCAL_DATA_KEYS) {
    try {
      storage().removeItem(key);
    } catch {
      // Storage is blocked: there is nothing kept here to clear.
    }
  }
}
