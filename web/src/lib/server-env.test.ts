import { describe, expect, it } from "vitest";

import { accountsState, healthBody } from "@/lib/server-env";

const KEY = "sb_publishable_test_key_value";
const URL_OK = "https://abcdefgh.supabase.co";

describe("accountsState", () => {
  it("is on with a valid https address and key", () => {
    expect(accountsState({ url: URL_OK, key: KEY })).toBe("on");
  });

  it("allows http only on localhost", () => {
    expect(accountsState({ url: "http://localhost:54321", key: KEY })).toBe(
      "on",
    );
    expect(accountsState({ url: "http://example.com", key: KEY })).toBe("off");
  });

  it("is off when a setting is missing or blank", () => {
    expect(accountsState({ url: undefined, key: undefined })).toBe("off");
    expect(accountsState({ url: URL_OK, key: undefined })).toBe("off");
    expect(accountsState({ url: undefined, key: KEY })).toBe("off");
    expect(accountsState({ url: "  ", key: KEY })).toBe("off");
    expect(accountsState({ url: URL_OK, key: "  " })).toBe("off");
  });

  it("is off for an address that is not a URL", () => {
    expect(accountsState({ url: "not a url", key: KEY })).toBe("off");
  });
});

describe("healthBody", () => {
  it("has exactly ok and accounts", () => {
    expect(healthBody({ url: URL_OK, key: KEY })).toEqual({
      ok: true,
      accounts: "on",
    });
    expect(Object.keys(healthBody({ url: undefined, key: undefined }))).toEqual(
      ["ok", "accounts"],
    );
  });

  it("never carries the key or the address", () => {
    const text = JSON.stringify(healthBody({ url: URL_OK, key: KEY }));
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("supabase");
  });
});
