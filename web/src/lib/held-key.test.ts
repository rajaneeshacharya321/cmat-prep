import { describe, expect, it } from "vitest";
import { isHeldMarkKey } from "./held-key";

describe("isHeldMarkKey", () => {
  it("drops repeats of answer and flag keys", () => {
    for (const key of ["a", "B", "c", "D", "1", "4", "m", "M"])
      expect(isHeldMarkKey(key, true)).toBe(true);
  });

  it("keeps the first press of every answer and flag key", () => {
    for (const key of ["a", "b", "c", "d", "1", "2", "3", "4", "m", "M"])
      expect(isHeldMarkKey(key, false)).toBe(false);
  });

  it("drops repeats of every answer and flag key", () => {
    for (const key of ["a", "b", "c", "d", "1", "2", "3", "4", "m"])
      expect(isHeldMarkKey(key, true)).toBe(true);
  });

  it("lets other keys repeat", () => {
    for (const key of ["arrowleft", "arrowright", "e", "5"])
      expect(isHeldMarkKey(key, true)).toBe(false);
  });
});
