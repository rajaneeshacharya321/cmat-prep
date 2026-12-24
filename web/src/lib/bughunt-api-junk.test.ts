/// <reference types="vite/client" />
// Junk sent to every write route by a signed-in caller: it is refused with a
// 4xx before the database hears about it.
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/supabase/server", () => {
  const nothing = { data: null, error: null, count: 0, status: 200 };
  const chain: unknown = new Proxy(function () {}, {
    get: (_, key) =>
      key === "then"
        ? (done: (value: unknown) => unknown) => done(nothing)
        : chain,
    apply: () => chain,
  });
  const user = { id: "00000000-0000-4000-8000-00000000000a" };
  return {
    createServerAuthClient: async () => ({
      rpc: (name: string) => {
        asked.push(name);
        return chain;
      },
      from: (name: string) => {
        asked.push(name);
        return chain;
      },
      auth: {
        getUser: async () => ({ data: { user }, error: null }),
        getSession: async () => ({ data: { session: { user } }, error: null }),
        getClaims: async () => ({
          data: { claims: { sub: user.id } },
          error: null,
        }),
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
// These read no body: there is nothing in it to refuse.
const NO_BODY = ["/api/attempts/[id]/submit"];

// Editor saves hand any object to a SQL function, which does the checking
// (editor-db.test.ts, notices-db.test.ts).
const CHECKED_IN_SQL = ["/api/editor/tests", "/api/editor/notices"];

const JUNK = {
  "not JSON": "{oops",
  null: "null",
  "a list": "[1,2]",
  "a string": '"hello"',
  "wrong types": '{"test":5,"questionId":{},"on":"yes","kind":[],"changes":7}',
};

const writes = Object.entries(routes).flatMap(([file, module]) => {
  const route = file.replace("../app", "").replace("/route.ts", "");
  if (NO_BODY.includes(route)) return [];
  return ["POST", "PUT", "PATCH", "DELETE"]
    .filter((method) => module[method])
    .map((method) => ({
      route,
      name: `${method} ${route}`,
      method,
      path: route.replace("[id]", ID).replace("[slug]", "demo"),
      run: module[method],
    }));
});

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

let caller = 0;

describe.each(writes)("$name", ({ method, route, path, run }) => {
  it.each(Object.entries(JUNK))("refuses %s", async (kind, body) => {
    if (kind === "wrong types" && CHECKED_IN_SQL.includes(route)) return;
    asked.length = 0;
    caller += 1;
    const request = new NextRequest(`http://localhost:3100${path}`, {
      method,
      headers: {
        origin: "http://localhost:3100",
        "content-type": "application/json",
        // Its own address each time, so no rate limit is met.
        "x-forwarded-for": `10.0.${caller >> 8}.${caller & 255}`,
      },
      body,
    });
    const response = await run(request, {
      params: Promise.resolve({ id: ID, slug: "demo" }),
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(asked).toEqual([]);
  });
});
