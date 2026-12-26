// The database can be behind the code: a migration not yet run makes PostgREST
// say "no such function" (PGRST202). Every API route must then answer 503
// not_set_up, so the screens can say so, and never a bare server error (t580).
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ rpc: [] as string[] }));
vi.mock("@/lib/supabase/server", () => {
  const missing = { code: "PGRST202", message: "Could not find the function" };
  return {
    createServerAuthClient: async () => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: "00000000-0000-0000-0000-00000000000a" } },
          error: null,
        }),
        signOut: async () => ({ error: null }),
      },
      rpc: async (name: string) => {
        calls.rpc.push(name);
        return { data: null, error: missing, status: 404 };
      },
    }),
  };
});

const ID = "10000000-0000-4000-8000-000000000001";
const UUID = "20000000-0000-4000-8000-000000000002";

// A request each route accepts, so that it gets as far as the database.
type Case = [
  route: string,
  method: "GET" | "POST",
  query?: string,
  body?: unknown,
];
const cases: Case[] = [
  ["account/close", "POST", "", { confirm: "close my account" }],
  ["account/delete", "POST", "", { confirm: "delete my data" }],
  ["account/export", "GET"],
  ["activity", "GET", "?days=30"],
  ["attempts", "POST", "", { test: "mock-1" }],
  ["attempts/history", "GET"],
  ["attempts/[id]", "GET"],
  [
    "attempts/[id]/answers",
    "POST",
    "",
    {
      answers: [
        {
          position: 0,
          chosen: 1,
          flagged: false,
          seq: 1,
          baseRevision: 0,
          clientId: UUID,
          operationId: UUID,
        },
      ],
    },
  ],
  ["attempts/[id]/position", "POST", "", { position: 0, baseRevision: 0 }],
  ["attempts/[id]/submit", "POST"],
  ["bookmarks", "GET"],
  ["bookmarks", "POST", "", { questionId: "q-0", on: true }],
  ["bookmarks/texts", "GET", "?id=q-0"],
  ["consents", "GET"],
  [
    "consents",
    "POST",
    "",
    { kind: "analytics", version: "v1", accepted: true },
  ],
  ["editor/notices", "GET"],
  [
    "editor/notices",
    "POST",
    "",
    {
      title: "Notice",
      sourceUrl: "https://example.org/n",
      publishedOn: "2026-01-01",
      checkedOn: "2026-01-02",
      eventOn: null,
      published: false,
    },
  ],
  ["editor/reports", "GET"],
  ["editor/reports", "POST", "", { id: UUID, status: "fixed" }],
  ["editor/stats/[slug]", "GET"],
  ["editor/tests", "GET"],
  [
    "editor/tests",
    "POST",
    "",
    {
      slug: "ed-1",
      title: "Test",
      durationMinutes: 10,
      marksPerCorrect: 1,
      questions: [
        {
          questionId: "e-1",
          section: "Verbal",
          stem: "Pick",
          options: ["a", "b", "c", "d"],
          correct: 0,
          explanation: "why",
        },
      ],
    },
  ],
  ["editor/tests/[slug]", "GET"],
  ["editor/tests/[slug]", "POST", "", { published: true }],
  ["mistakes", "GET"],
  ["notices", "GET"],
  ["practice", "GET"],
  [
    "practice",
    "POST",
    "",
    { testId: UUID, position: 0, chosen: 1, number: null },
  ],
  ["progress", "GET"],
  ["reports", "GET"],
  ["reports", "POST", "", { questionId: "q-0", kind: "typo" }],
  ["tests", "GET"],
];

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://behind.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_behind");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("an API route whose database function is missing", () => {
  it.each(cases)("%s %s", async (route, method, query = "", body) => {
    const handlers = await import(`../app/api/${route}/route`);
    const path = route.replace("[id]", ID).replace("[slug]", "mock-1");
    const before = calls.rpc.length;
    const response: Response = await handlers[method](
      new Request(`http://localhost/api/${path}${query}`, {
        method,
        body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      }),
      { params: Promise.resolve({ id: ID, slug: "mock-1" }) },
    );
    expect({
      asked: calls.rpc.length > before,
      status: response.status,
      body: await response.json(),
    }).toEqual({ asked: true, status: 503, body: { error: "not_set_up" } });
  });

  // A new route has to be added above. The health routes report, not fail.
  it("covers every route", () => {
    const api = join(__dirname, "..", "app", "api");
    const routes = readdirSync(api, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file.endsWith("/route.ts"))
      .map((file) => file.slice(0, -"/route.ts".length))
      .filter((route) => !route.startsWith("health"));
    expect([...new Set(cases.map(([route]) => route))].sort()).toEqual(
      routes.sort(),
    );
  });
});
