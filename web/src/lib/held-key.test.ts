import { describe, expect, it } from "vitest";
import { isHeldMarkKey } from "./held-key";

describe("isHeldMarkKey", () => {
  it("drops repeats of answer and flag keys", () => {
    for (const key of ["a", "B", "c", "D", "1", "4", "m", "M"])
      expect(isHeldMarkKey(key, true)).toBe(true);
  });

  it("keeps the first press", () => {
    expect(isHeldMarkKey("a", false)).toBe(false);
    expect(isHeldMarkKey("m", false)).toBe(false);
  });

  it("lets other keys repeat", () => {
    for (const key of ["arrowleft", "arrowright", "e", "5"])
      expect(isHeldMarkKey(key, true)).toBe(false);
  });
});
