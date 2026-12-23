import { describe, expect, it } from "vitest";
import { createLimiter } from "./rate-limit";

describe("rate limiter keys", () => {
  it("keeps only the start of a very long key", () => {
    const limiter = createLimiter(1, 60_000);
    const start = "a".repeat(128);
    expect(limiter.hit(`${start}one`, 0).ok).toBe(true);
    expect(limiter.hit(`${start}two`, 1).ok).toBe(false);
  });
});
