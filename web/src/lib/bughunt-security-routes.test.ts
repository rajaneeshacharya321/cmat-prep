// Every route that changes something must refuse another site (T-229). The test
// finds the routes on disk, so a new one without the guard fails here.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const api = fileURLToPath(new URL("../app/", import.meta.url));
const routes = readdirSync(api, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => file.endsWith("route.ts"));

const WRITES = ["POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

describe("write routes", () => {
  it("are found", () => {
    expect(routes).toContain("api/attempts/route.ts");
  });

  it("all answer 403 to a cross-site request", async () => {
    const open: string[] = [];
    let checked = 0;
    for (const file of routes) {
      const route: Record<string, unknown> = await import(
        /* @vite-ignore */ `${api}${file}`
      );
      for (const method of WRITES) {
        const handler = route[method] as Handler | undefined;
        if (!handler) continue;
        checked += 1;
        const response = await handler(
          new Request("https://cmat.test/api", {
            method,
            headers: { "sec-fetch-site": "cross-site" },
            body: "{}",
          }),
          {
            params: Promise.resolve({
              id: "11111111-1111-4111-8111-111111111111",
              slug: "mock-1",
            }),
          },
        );
        if (response.status !== 403) open.push(`${method} ${file}`);
      }
    }
    expect(open).toEqual([]);
    expect(checked).toBeGreaterThan(5);
  }, 60_000);
});
