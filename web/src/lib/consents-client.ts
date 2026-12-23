// The browser side of consent decisions, over app/api/consents (queue task t71).
// No UI here. fetch is passed in, so it is tested with a fake.

import type { FetchLike } from "./attempt-client";
import type { CONSENT_KINDS } from "./consents-api";

export type ConsentKind = (typeof CONSENT_KINDS)[number];
export type ConsentRow = {
  kind: ConsentKind;
  version: string;
  accepted: boolean;
  at: string;
};
export type ConsentResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

const URL_PATH = "/api/consents";
const send: FetchLike = (input, init) => fetch(input, init);

async function call(
  doFetch: FetchLike,
  init?: Parameters<FetchLike>[1],
): Promise<ConsentResult<unknown>> {
  try {
    const res = await doFetch(URL_PATH, init);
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

// The latest decision per kind. Not signed in comes back as not_signed_in.
export async function loadConsents(doFetch: FetchLike = send) {
  return (await call(doFetch)) as ConsentResult<{ items: ConsentRow[] }>;
}

// Record one decision. recorded is false when the server already held it.
export async function saveConsent(
  kind: ConsentKind,
  version: string,
  accepted: boolean,
  doFetch: FetchLike = send,
) {
  return (await call(doFetch, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, version, accepted }),
  })) as ConsentResult<ConsentRow & { recorded: boolean }>;
}
