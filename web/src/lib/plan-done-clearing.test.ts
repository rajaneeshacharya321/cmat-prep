import { afterEach, describe, expect, it, vi } from "vitest";

import { LOCAL_DATA_KEYS } from "./account-client";
import { claimBrowserData, OWNER_KEY } from "./browser-owner";
import { PLAN_DONE_KEY } from "./study-plan-progress";
import { stubBrowser } from "./test-support";

describe("study plan marks belong to one student", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("are removed with the account's data", () => {
    expect(LOCAL_DATA_KEYS).toContain(PLAN_DONE_KEY);
  });

  it("do not show to the next account on the same computer", () => {
    const items = stubBrowser();
    items.set(OWNER_KEY, "alice");
    items.set(PLAN_DONE_KEY, '["2026-12-24"]');
    claimBrowserData("alice");
    expect(items.has(PLAN_DONE_KEY)).toBe(true);
    claimBrowserData("bob");
    expect(items.has(PLAN_DONE_KEY)).toBe(false);
  });
});
