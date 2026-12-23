import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Answers under /api can hold one student's data, so none may be cached.
const apiDir = fileURLToPath(new URL("../app/api", import.meta.url));

function findRoutes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return findRoutes(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

type Handler = (
  request: Request,
  context: { params: Promise<{ id: string }> },
) => Response | Promise<Response>;

const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const routes = findRoutes(apiDir);

describe("API responses without a session", { timeout: 30_000 }, () => {
  it("finds the routes", () => {
    expect(routes.length).toBeGreaterThan(5);
  });

  for (const file of routes) {
    const name = relative(apiDir, file).replaceAll("\\", "/");

    it(`${name} answers with no-store`, async () => {
      const route = (await import(/* @vite-ignore */ file)) as Record<
        string,
        Handler | undefined
      >;
      const handlers = methods.filter((method) => route[method]);
      expect(handlers.length).toBeGreaterThan(0);

      for (const method of handlers) {
        const response = await route[method]!(
          new Request("https://example.test/api", { method }),
          { params: Promise.resolve({ id: "none" }) },
        );
        expect(
          response.headers.get("cache-control"),
          `${method} ${response.status}`,
        ).toContain("no-store");
        // A missing session or setup is expected here; a crash is not.
        expect(response.status, method).not.toBe(500);
      }
    });
  }
});
