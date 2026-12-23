import { describe, expect, it } from "vitest";

import { createLimiter } from "./rate-limit";
import { fitsServerLimits } from "./sheet-sync";

const sheet = { at: 1, score: 1, total: 2, weakest: null };
const part = (category: string) => ({ category, right: 1, total: 1 });

describe("sheets the server would refuse are not sent", () => {
  it("counts the parts in bytes, not characters", () => {
    const nepali = "\u0915".repeat(100);
    const parts = Array.from({ length: 30 }, () => part(nepali));
    expect(JSON.stringify(parts).length).toBeLessThan(6000);
    expect(fitsServerLimits({ ...sheet, parts })).toBe(false);
  });

  it("keeps a short Nepali sheet", () => {
    const parts = [part("\u0917\u0923\u093f\u0924")];
    expect(fitsServerLimits({ ...sheet, parts })).toBe(true);
  });

  it("holds back a NUL character", () => {
    expect(fitsServerLimits({ ...sheet, name: "a\u0000" })).toBe(false);
    expect(fitsServerLimits({ ...sheet, weakest: "\u0000" })).toBe(false);
    const parts = [part("a\u0000")];
    expect(fitsServerLimits({ ...sheet, parts })).toBe(false);
  });
});

describe("the limiter's memory", () => {
  it("drops the oldest key when every window is still open", () => {
    const limiter = createLimiter(1, 60_000);
    expect(limiter.hit("first", 0).ok).toBe(true);
    for (let i = 0; i < 5001; i += 1) limiter.hit(`k${i}`, 1);
    // "first" was forgotten, so it starts a new window; the newest is still held.
    expect(limiter.hit("first", 2).ok).toBe(true);
    expect(limiter.hit("k5000", 2).ok).toBe(false);
  });
});
