import { describe, expect, it } from "vitest";

import { callbackUrl, nextFromSearch, signInHref } from "./after-sign-in";

describe("signInHref", () => {
  it("carries a page of this site", () => {
    expect(signInHref("/tests/mock-1")).toBe("/sign-in?next=%2Ftests%2Fmock-1");
  });

  it("stays plain for the desk, nothing, or another site", () => {
    for (const from of [
      "/dashboard",
      "/",
      "/sign-in",
      "/sign-in?error=callback",
      null,
      "",
      "https://evil.example",
      "//evil.example",
    ]) {
      expect(signInHref(from)).toBe("/sign-in");
    }
  });
});

describe("nextFromSearch", () => {
  it("round trips with signInHref", () => {
    const href = signInHref("/tests/mock-1?q=2");
    expect(nextFromSearch(href.slice("/sign-in".length))).toBe(
      "/tests/mock-1?q=2",
    );
  });

  it("falls back to the desk", () => {
    for (const search of [
      "",
      "?error=callback",
      "?next=%2F%2Fevil.example",
      "?next=https%3A%2F%2Fevil.example",
    ]) {
      expect(nextFromSearch(search)).toBe("/dashboard");
    }
  });
});

describe("callbackUrl", () => {
  it("keeps the address form the callback already receives", () => {
    expect(callbackUrl("http://localhost:3100", "")).toBe(
      "http://localhost:3100/auth/callback?next=%2Fdashboard",
    );
    expect(callbackUrl("https://x.np", "?next=%2Faccount")).toBe(
      "https://x.np/auth/callback?next=%2Faccount",
    );
  });
});
