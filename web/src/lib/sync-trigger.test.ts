import { describe, expect, it } from "vitest";

import { ATTEMPT_KEY } from "./attempt";
import { SHEETS_KEY } from "./desk";
import { MISTAKES_KEY } from "./mistake-notebook";
import { needsSync } from "./sync-trigger";

describe("what starts an account sync", () => {
  it("a change on this page, or the connection coming back", () => {
    expect(needsSync()).toBe(true);
    expect(needsSync({ type: "online" })).toBe(true);
  });

  it("synced data changed in another tab", () => {
    expect(needsSync({ key: SHEETS_KEY })).toBe(true);
    expect(needsSync({ key: MISTAKES_KEY })).toBe(true);
    expect(needsSync({ key: null })).toBe(true);
  });

  it("not another tab's answers or other keys", () => {
    expect(needsSync({ key: ATTEMPT_KEY })).toBe(false);
    expect(needsSync({ key: "cmat-unsent:abc" })).toBe(false);
  });
});
