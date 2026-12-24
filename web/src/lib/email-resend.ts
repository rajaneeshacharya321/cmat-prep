// Asking for a second sign-in email makes the first one useless: the browser
// keeps only the newest secret (docs/BACKEND-SIGNIN-CHECK.md). Supabase also
// sends at most one a minute to an address. So the page makes the student wait.

export const RESEND_WAIT_MS = 60_000;

export type Sent = { email: string; at: number };

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// Whole seconds still to wait before this address may be asked for again.
export function secondsToWait(
  last: Sent | null,
  email: string,
  now: number,
): number {
  if (!last || !same(last.email, email)) return 0;
  const left = last.at + RESEND_WAIT_MS - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export function waitMessage(seconds: number): string {
  const unit = seconds === 1 ? "second" : "seconds";
  return `An email was just sent to this address. Use that one, or wait ${seconds} ${unit}: a new email cancels the old link.`;
}

export function sendFailure(error: unknown): string {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 429
    ? "Too many emails just now. Wait a minute, then try again."
    : "The email link was not sent. Check the address and try again.";
}
