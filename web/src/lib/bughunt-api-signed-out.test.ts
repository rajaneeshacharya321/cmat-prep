/// <reference types="vite/client" />
// Accounts on, nobody signed in: every route that reads or writes a student's
// data says so with 401 (or refuses the input first) and never with a server
// fault. The fake client answers as Supabase answers the anon role.
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

const DENIED = {
  data: null,
  error: { code: "42501", message: "permission denied for function" },
  count: null,
  status: 401,
};

vi.mock("@/lib/supabase/server", () => {
  // Any chain of calls (from().select().eq()...) ends in the refusal.
  const chain: unknown = new Proxy(function () {}, {
    get: (_, key) =>
      key === "then"
        ? (done: (value: unknown) => unknown) => done(DENIED)
        : chain,
    apply: () => chain,
  });
  const noSession = async () => ({
    data: { user: null, session: null, claims: null },
    error: { name: "AuthSessionMissingError", message: "no session" },
  });
  return {
    createServerAuthClient: async () => ({
      rpc: () => chain,
      from: () => chain,
      auth: {
        getUser: noSession,
        getSession: noSession,
        getClaims: noSession,
        signOut: async () => ({ error: null }),
      },
    }),
  };
});

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Response | Promise<Response>;

const routes = import.meta.glob<Record<string, Handler>>(
  "../app/api/**/route.ts",
  { eager: true },
);
const ID = "00000000-0000-4000-8000-000000000001";
// Meant for everyone, signed in or not.
const PUBLIC = ["/api/health", "/api/health/db", "/api/notices"];

const handlers = Object.entries(routes).flatMap(([file, module]) => {
  const path = file.replace("../app", "").replace("/route.ts", "");
  if (PUBLIC.includes(path)) return [];
  return ["GET", "POST", "PUT", "PATCH", "DELETE"]
    .filter((method) => module[method])
    .map((method) => ({
      name: `${method} ${path}`,
      method,
      path: path.replace("[id]", ID).replace("[slug]", "demo"),
      run: module[method],
    }));
});

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

describe("every student API route, signed out", () => {
  it.each(handlers)("$name", async ({ method, path, run }) => {
    const request = new NextRequest(`http://localhost:3100${path}`, {
      method,
      headers: {
        origin: "http://localhost:3100",
        "content-type": "application/json",
      },
      body: method === "GET" ? undefined : "{}",
    });
    const response = await run(request, {
      params: Promise.resolve({ id: ID, slug: "demo" }),
    });
    const body = (await response.json()) as { error?: string };

    expect(response.headers.get("cache-control")).toContain("no-store");
    // 400: an empty body is refused before the database is asked.
    expect([400, 401], `${response.status} ${body.error}`).toContain(
      response.status,
    );
  });
});
