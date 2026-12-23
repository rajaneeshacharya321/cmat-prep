// Each browser check in tools/ opens headless Chrome on a debug port. Two
// scripts on one port read each other's pages when run at once, which shows up
// as false failures, so every script needs its own.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TOOLS = join(__dirname, "..", "..", "..", "tools");

/** The default debug port: written in the flag, or in `port = ... 9347`. */
function portOf(source: string): number | null {
  const found =
    /remote-debugging-port=(\d+)/.exec(source) ??
    /const port = [^;\n]*?\b(9\d{3})\b/.exec(source);
  return found ? Number(found[1]) : null;
}

// The public copy of the repository has no tools/ folder.
describe.skipIf(!existsSync(TOOLS))("browser check scripts", () => {
  it("do not share a Chrome debug port", () => {
    const owners = new Map<number, string[]>();
    for (const name of readdirSync(TOOLS)) {
      if (!name.endsWith(".mjs")) continue;
      const port = portOf(readFileSync(join(TOOLS, name), "utf8"));
      if (port !== null) owners.set(port, [...(owners.get(port) ?? []), name]);
    }
    expect(owners.size).toBeGreaterThan(5);
    expect([...owners].filter(([, names]) => names.length > 1)).toEqual([]);
  });
});
