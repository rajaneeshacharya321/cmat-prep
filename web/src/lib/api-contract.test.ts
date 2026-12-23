// Every API route, found on disk so a new one cannot be forgotten (queue task
// t77). With no Supabase keys each handler must answer 503 accounts_off and
// must never be cached. /api/health is the one route that works without keys.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = fileURLToPath(new URL("../app/api", import.meta.url));
const routes = readdirSync(root, { recursive: true, encoding: "utf8" })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => name.endsWith("/route.ts") && name !== "health/route.ts")
  .sort();

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (request: Request, context: unknown) => Promise<Response>;

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

// The first import of a route compiles a lot; in a full run that can pass the
// default 5 seconds.
describe("every API route with accounts off", { timeout: 30_000 }, () => {
  it("finds the routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(12);
  });

  it.each(routes)("%s", async (file) => {
    const route = (await import(/* @vite-ignore */ join(root, file))) as Record<
      string,
      Handler | undefined
    >;
    const methods = METHODS.filter((method) => route[method]);
    expect(methods.length).toBeGreaterThan(0);
    for (const method of methods) {
      const request = new Request("http://localhost/api/test", {
        method,
        body: method === "GET" ? undefined : "{}",
      });
      const response = await route[method]!(request, {
        params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }),
      });
      expect([method, response.status]).toEqual([method, 503]);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "accounts_off" });
    }
  });
});
