import { describe, expect, it } from "vitest";

import { createLimiter } from "./rate-limit";

describe("createLimiter", () => {
  it("allows up to the limit, then refuses with a retry time", () => {
    const l = createLimiter(3, 60_000);
    expect(l.hit("a", 0).ok).toBe(true);
    expect(l.hit("a", 1000).ok).toBe(true);
    expect(l.hit("a", 2000).ok).toBe(true);
    const over = l.hit("a", 3000);
    expect(over.ok).toBe(false);
    expect(over.retryAfter).toBe(57);
  });

  it("counts each key on its own", () => {
    const l = createLimiter(1, 60_000);
    expect(l.hit("a", 0).ok).toBe(true);
    expect(l.hit("b", 0).ok).toBe(true);
    expect(l.hit("a", 1).ok).toBe(false);
  });

  it("starts a new window after the time is up", () => {
    const l = createLimiter(1, 1000);
    expect(l.hit("a", 0).ok).toBe(true);
    expect(l.hit("a", 500).ok).toBe(false);
    expect(l.hit("a", 1000).ok).toBe(true);
  });

  it("never reports a retry time below one second", () => {
    const l = createLimiter(1, 1000);
    l.hit("a", 0);
    expect(l.hit("a", 999).retryAfter).toBe(1);
  });
});
