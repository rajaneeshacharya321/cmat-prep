import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A renamed API folder would leave a browser client calling a 404.
const libDir = fileURLToPath(new URL(".", import.meta.url));
const appDir = fileURLToPath(new URL("../app", import.meta.url));

const calls = readdirSync(libDir)
  .filter((name) => name.endsWith("-client.ts"))
  .flatMap((name) => {
    const source = readFileSync(`${libDir}/${name}`, "utf8");
    const paths = source.matchAll(/["'`](\/api\/[a-z0-9/-]+)/g);
    return [...paths].map((match) => ({ client: name, path: match[1] }));
  });

describe("browser clients", () => {
  it("are found with their API paths", () => {
    expect(calls.length).toBeGreaterThan(5);
  });

  it("only call API routes that exist", () => {
    const missing = calls.filter(({ path }) => {
      const route = path.endsWith("/") ? `${path}[slug]` : path;
      return !existsSync(`${appDir}${route}/route.ts`);
    });
    expect(missing).toEqual([]);
  });
});
