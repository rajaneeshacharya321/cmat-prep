/// <reference types="vite/client" />
// Every API route at once, with accounts off: a new route that forgets the
// guest-desk answer, lets a cache keep it or throws is caught here.
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Response | Promise<Response>;

const routes = import.meta.glob<Record<string, Handler>>(
  "../app/api/**/route.ts",
  { eager: true },
);
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const ID = "00000000-0000-4000-8000-000000000001";

const handlers = Object.entries(routes).flatMap(([file, module]) => {
  const path = file.replace("../app", "").replace("/route.ts", "");
  return METHODS.filter((method) => module[method]).map((method) => ({
    name: `${method} ${path}`,
    method,
    path: path.replace("[id]", ID).replace("[slug]", "demo"),
    run: module[method],
  }));
});

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
});

describe("every API route with accounts off", () => {
  it("finds the routes", () => {
    expect(handlers.length).toBeGreaterThan(15);
  });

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

    expect(response.headers.get("cache-control")).toContain("no-store");
    if (path === "/api/health") {
      expect(response.status).toBe(200);
      return;
    }
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "accounts_off" });
  });
});
