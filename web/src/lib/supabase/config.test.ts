import { describe, expect, it } from "vitest";
import { readAuthConfig, safeNext } from "./config";

describe("auth config", () => {
  it("is off until both values are given", () => {
    expect(readAuthConfig({ url: undefined, key: undefined })).toBeNull();
    expect(
      readAuthConfig({ url: "https://x.supabase.co", key: undefined }),
    ).toBeNull();
    expect(readAuthConfig({ url: "", key: "abc" })).toBeNull();
  });
  it("takes an https address and a key", () => {
    expect(
      readAuthConfig({ url: " https://x.supabase.co ", key: " abc " }),
    ).toEqual({
      url: "https://x.supabase.co",
      key: "abc",
    });
  });
  it("refuses plain http except on this computer", () => {
    expect(
      readAuthConfig({ url: "http://x.supabase.co", key: "abc" }),
    ).toBeNull();
    expect(
      readAuthConfig({ url: "http://localhost:54321", key: "abc" }),
    ).not.toBeNull();
  });
  it("refuses an address that is not one", () => {
    expect(readAuthConfig({ url: "not a url", key: "abc" })).toBeNull();
  });
});

describe("safeNext", () => {
  it("keeps a path on this site", () => {
    expect(safeNext("/sample")).toBe("/sample");
  });
  it("falls back to the desk for anything else", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext("https://evil.example")).toBe("/dashboard");
    expect(safeNext("//evil.example")).toBe("/dashboard");
    expect(safeNext("/\\evil.example")).toBe("/dashboard");
  });
});
