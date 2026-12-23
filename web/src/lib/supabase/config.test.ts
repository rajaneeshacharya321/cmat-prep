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
  it("keeps paths with a query, hash and encoded characters", () => {
    expect(safeNext("/sample?x=1#top")).toBe("/sample?x=1#top");
    expect(safeNext("/guides?q=a%20b")).toBe("/guides?q=a%20b");
    expect(safeNext("/a%2Fb")).toBe("/a%2Fb");
    expect(safeNext("/")).toBe("/");
  });
  it("refuses what a browser reads as another site", () => {
    const refused = [
      "/\t/evil.example", // the URL parser deletes the tab: "//evil.example"
      "/\n/evil.example",
      "/\r/evil.example",
      "/\u0000/evil.example",
      "/ /evil.example",
      "/\u2028/evil.example",
      "/\\/evil.example",
      "/%5Cevil.example", // encoded backslash
      "/%2Fevil.example", // encoded slash: "//evil.example"
      "/%2f%2fevil.example",
      "/%252Fevil.example", // encoded twice
      "/%09/evil.example", // encoded tab
      "/%0a/evil.example",
      "/%",
      "/%E0%A4%A",
      "javascript:alert(1)",
      "/\\\\evil.example",
      "evil.example",
      "",
    ];
    for (const value of refused) {
      expect(safeNext(value), JSON.stringify(value)).toBe("/dashboard");
    }
  });
  it("refuses a very long value", () => {
    expect(safeNext("/" + "a".repeat(600))).toBe("/dashboard");
  });
  it("never resolves to another origin", () => {
    const origin = "https://cmat.example";
    const values = ["/sample", "/\t/evil.example", "/%2Fevil.example", "//x.y"];
    for (const value of values) {
      const target = new URL(safeNext(value), origin);
      expect(target.origin, JSON.stringify(value)).toBe(origin);
    }
  });
});
