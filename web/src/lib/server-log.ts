// One-line JSON error log for the API routes (BACKEND t44).
//
// Safe by construction: the line is built from an allow-list of four short,
// checked fields (route, code, status, request id). The error message, stack,
// request body, answers, cookies, tokens and keys are never read, so they can
// not end up in a log, whatever an error happens to contain.

const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;
const SAFE_ROUTE = /^[A-Za-z0-9_./[\]:-]{1,96}$/;

export type LogContext = {
  status?: number;
  requestId?: string | null;
};

export type ServerLogLine = {
  level: "error";
  route: string;
  code: string;
  status: number;
  requestId: string;
};

function token(value: unknown, fallback: string): string {
  return typeof value === "string" && SAFE_TOKEN.test(value) ? value : fallback;
}

// A short machine code only: the error's `code` field when it is a safe token
// (for example a Postgres "23505" or a Node "ECONNRESET"), else the error class
// name, else "unknown". Messages are never used.
function errorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && SAFE_TOKEN.test(code)) return code;
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && SAFE_TOKEN.test(name)) return name;
  }
  return "unknown";
}

export function buildServerLogLine(
  route: string,
  error: unknown,
  ctx: LogContext = {},
): ServerLogLine {
  const status =
    typeof ctx.status === "number" &&
    Number.isInteger(ctx.status) &&
    ctx.status >= 100 &&
    ctx.status <= 599
      ? ctx.status
      : 500;
  return {
    level: "error",
    route: SAFE_ROUTE.test(route) ? route : "unknown",
    code: errorCode(error),
    status,
    requestId: token(ctx.requestId, "none"),
  };
}

// Prints exactly one JSON line to stderr. Never throws: logging must not turn
// a handled error into a second one.
export function logServerError(
  route: string,
  error: unknown,
  ctx: LogContext = {},
): void {
  try {
    console.error(JSON.stringify(buildServerLogLine(route, error, ctx)));
  } catch {
    // nothing safe left to do
  }
}

// The caller's request id (x-request-id, or the host's own id header) when it
// is a safe token, else a fresh random one, so one failing call can be traced.
export function requestIdFrom(request: Request): string {
  for (const name of ["x-request-id", "x-vercel-id"]) {
    const value = request.headers.get(name);
    if (value && SAFE_TOKEN.test(value)) return value;
  }
  return crypto.randomUUID();
}
