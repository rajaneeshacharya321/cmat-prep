// The pure parts of the test screen (t202). Nothing here touches the DOM.
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

// What was typed in a numeric box: null for an empty box (no answer), undefined
// for something that is not a number yet (so nothing is sent).
export function parseTyped(text: string): number | null | undefined {
  const clean = text.trim();
  if (clean === "") return null;
  // Digits grouped with commas (1,200 or 1,20,000) are read as written.
  const plain = /^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(clean)
    ? clean.replaceAll(",", "")
    : clean;
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(plain)) return undefined;
  const value = Number(plain);
  return Math.abs(value) < 1e15 ? value : undefined;
}

export type Explanation = {
  answer_line: string;
  method: string[];
  shortcut?: string;
  trap?: string;
};

// Checked by hand: a validation library is too heavy for a first load (T-171).
export function parseExplanation(raw: unknown): Explanation | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { answer_line, method, shortcut, trap } = raw as Record<
    string,
    unknown
  >;
  if (typeof answer_line !== "string" || !Array.isArray(method)) return null;
  if (!method.every((step) => typeof step === "string")) return null;
  return {
    answer_line,
    method: method as string[],
    ...(typeof shortcut === "string" ? { shortcut } : {}),
    ...(typeof trap === "string" ? { trap } : {}),
  };
}

const MESSAGES: Record<string, string> = {
  accounts_off: "Accounts are not set up on this site yet.",
  not_set_up: "This part of the site is not set up yet.",
  not_signed_in: "Sign in to take tests and keep your results.",
  not_found: "That test or attempt was not found.",
  test_expired: "This test is being updated. Try another one for now.",
  too_many_attempts:
    "You have started 50 tests in the last 24 hours. Try again tomorrow.",
  too_many_operations:
    "No more changes can be saved for this attempt. Submit to keep what is saved.",
  rate_limited: "Too many requests. Wait a moment, then try again.",
  offline: "No connection. Check your internet, then try again.",
  network: "No connection. Check your internet, then try again.",
};

export function errorMessage(code: string): string {
  return MESSAGES[code] ?? "Something went wrong. Try again.";
}

export function isRetryableProblem(code: string): boolean {
  return code !== "accounts_off" && code !== "not_set_up";
}

// The code an API client put on its error, without loading the client to ask.
export function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "server_error";
}
