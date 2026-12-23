// Bug hunt (t162): "delete my data" cleared the saved sheets but left the mistake
// notebook (added later, T-072) in the browser.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { deleteMyAccountData, LOCAL_DATA_KEYS } from "./account-client";
import { claimBrowserData, OWNER_KEY } from "./browser-owner";
import { MISTAKES_KEY } from "./mistake-notebook";

// Settings, and the name on the question paper (never sent): kept on purpose.
const KEPT = [
  "cmat-calendar",
  "cmat-candidate",
  "cmat-play-animations",
  "cmat-sound",
  "cmat-test-settings",
];

describe("delete my data", () => {
  it("also clears the mistake notebook", async () => {
    const removed: string[] = [];
    const result = await deleteMyAccountData(
      async () => ({ status: 200, json: async () => ({ deleted: {} }) }),
      () => ({ removeItem: (key) => void removed.push(key) }),
    );
    expect(result.ok).toBe(true);
    expect(removed).toContain(MISTAKES_KEY);
  });

  // Whatever delete clears is personal, so a second account must not inherit it.
  it("is matched by what a different account's sign-in clears", () => {
    const removed: string[] = [];
    vi.stubGlobal("localStorage", {
      getItem: () => "first-account",
      setItem: () => {},
      removeItem: (key: string) => void removed.push(key),
    });
    vi.stubGlobal("window", { dispatchEvent: () => true });
    claimBrowserData("second-account");
    vi.unstubAllGlobals();
    const missed = LOCAL_DATA_KEYS.filter(
      (key) => key !== OWNER_KEY && !removed.includes(key),
    );
    expect(missed).toEqual([]);
  });

  // A new browser key must be added to one list or the other.
  it("has an answer for every storage key in lib", () => {
    const dir = path.join(process.cwd(), "src/lib");
    const keys = readdirSync(dir)
      .filter((file) => file.endsWith(".ts") && !file.includes(".test."))
      .flatMap((file) => {
        const text = readFileSync(path.join(dir, file), "utf8");
        const found = text.matchAll(/_KEY\b[^=\n]*=\s*"(cmat-[a-z-]+)"/g);
        const short = text.matchAll(/const KEY = "(cmat-[a-z-]+)"/g);
        return [...found, ...short].map((match) => match[1]);
      });
    expect(keys.length).toBeGreaterThan(5);
    const unknown = keys.filter(
      (key) => !LOCAL_DATA_KEYS.includes(key) && !KEPT.includes(key),
    );
    expect(unknown).toEqual([]);
  });
});
