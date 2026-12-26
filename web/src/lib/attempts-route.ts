import { NextResponse } from "next/server";

import type { ApiResult } from "@/lib/attempts-api";
import { watchMissingFunctions } from "@/lib/missing-function";
import { createLimiter, type Limiter } from "@/lib/rate-limit";
import { isCrossSite, readCapped } from "@/lib/request-guard";
import { logServerError, requestIdFrom } from "@/lib/server-log";
import { authConfig } from "@/lib/supabase/config";
import { createServerAuthClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createServerAuthClient>>;

// Every attempt route goes through here. With no Supabase keys the site is a
// guest desk and there is nothing to call: 503. Nothing is cached, because an
// attempt changes with every answer and holds one student's work.
export async function withStudent(
  work: (supabase: Client) => Promise<ApiResult>,
  request?: Request,
): Promise<NextResponse> {
  const config = authConfig();
  const headers = { "Cache-Control": "no-store" };
  if (!config) {
    return NextResponse.json(
      { error: "accounts_off" },
      { status: 503, headers },
    );
  }
  try {
    const supabase = await createServerAuthClient(config);
    const failed: [string, { code?: string }][] = [];
    const missing = watchMissingFunctions(supabase, (name, error) =>
      failed.push([name, error]),
    );
    const { status, body } = await work(supabase);
    // Database errors come back as values, so nothing was thrown or logged yet.
    if (status >= 500) {
      const requestId = request ? requestIdFrom(request) : null;
      for (const [name, error] of failed) {
        logServerError(`rpc:${name}`, error, { status, requestId });
      }
    }
    // Only a failed answer is renamed: a route that can do without the function
    // (exam settings fall back to the built-in numbers) still succeeds.
    if (status >= 500 && missing()) {
      return NextResponse.json(
        { error: "not_set_up" },
        { status: 503, headers },
      );
    }
    return NextResponse.json(body, { status, headers });
  } catch (error) {
    logServerError("withStudent", error, {
      status: 502,
      requestId: request ? requestIdFrom(request) : null,
    });
    return NextResponse.json(
      { error: "server_error" },
      { status: 502, headers },
    );
  }
}

// A body that is not JSON is treated as an empty one, which the checks refuse.
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

function refuse(
  status: number,
  error: string,
  extra: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...extra } },
  );
}

type WriteGuard = { limiter: Limiter; maxBytes: number };

// Write route limits (fixed one-minute windows, in memory, best effort):
// - save answers: 500 full answers (ids and revisions included, about 300
//   bytes each) stay under 160 KB, see save-size.test.ts; 120 saves a minute per
//   IP and attempt is far above a real autosave rhythm.
// - start an attempt: the body is {"test": "<slug>"}, so 4 KB is generous. A
//   mock day starts a whole lab behind one IP at once: 300 a minute per IP.
//   The database limits how many tests one student starts in a day.
// - submit: no body is read, 1 KB is a ceiling; 10 a minute per IP and attempt
//   (a student submits once, a retry after a bad connection is a few).
export const SAVE_MAX_BYTES = 160 * 1024;
export const START_MAX_BYTES = 4 * 1024;
export const SUBMIT_MAX_BYTES = 1024;
const saveGuard: WriteGuard = {
  limiter: createLimiter(120, 60_000),
  maxBytes: SAVE_MAX_BYTES,
};
const startGuard: WriteGuard = {
  limiter: createLimiter(300, 60_000),
  maxBytes: START_MAX_BYTES,
};
const submitGuard: WriteGuard = {
  limiter: createLimiter(10, 60_000),
  maxBytes: SUBMIT_MAX_BYTES,
};

// Runs before any database work: a request from another site is 403, too many
// calls is 429, a body over the size cap is 413. Otherwise the parsed body is
// returned for the real checks.
export async function guardWrite(
  request: Request,
  key: string,
  guard: WriteGuard,
): Promise<{ reply: NextResponse } | { body: unknown }> {
  // Before the limiter, so another site cannot use up a student's allowance.
  if (isCrossSite(request)) return { reply: refuse(403, "cross_site") };
  const hit = guard.limiter.hit(key);
  if (!hit.ok) {
    return {
      reply: refuse(429, "rate_limited", {
        "Retry-After": String(hit.retryAfter),
      }),
    };
  }
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > guard.maxBytes) {
    return { reply: refuse(413, "too_large") };
  }
  let text: string | null;
  try {
    text = await readCapped(request, guard.maxBytes);
  } catch {
    return { body: null };
  }
  if (text === null) return { reply: refuse(413, "too_large") };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { body: null };
  }
}

export function guardSave(request: Request, attemptId: string) {
  return guardWrite(request, `${clientIp(request)}:${attemptId}`, saveGuard);
}

export function guardStart(request: Request) {
  return guardWrite(request, clientIp(request), startGuard);
}

export function guardSubmit(request: Request, attemptId: string) {
  return guardWrite(request, `${clientIp(request)}:${attemptId}`, submitGuard);
}
