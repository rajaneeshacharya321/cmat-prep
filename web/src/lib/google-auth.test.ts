import { describe, expect, it } from "vitest";

import { googleAuthEnabled } from "./supabase/config";

describe("googleAuthEnabled", () => {
  it("is disabled when the public flag is missing", () => {
    expect(googleAuthEnabled(undefined)).toBe(false);
  });

  it("is enabled only for an explicit true value", () => {
    expect(googleAuthEnabled("true")).toBe(true);
    expect(googleAuthEnabled(" TRUE ")).toBe(true);
    expect(googleAuthEnabled("false")).toBe(false);
    expect(googleAuthEnabled("1")).toBe(false);
    expect(googleAuthEnabled("enabled")).toBe(false);
  });
});
