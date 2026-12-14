import { describe, expect, it } from "vitest";

import { playSound, recipes } from "./sound";

describe("sounds", () => {
  it("are all short and quiet", () => {
    for (const parts of Object.values(recipes)) {
      for (const part of parts) {
        expect(part.gain).toBeLessThanOrEqual(0.2);
        expect((part.at ?? 0) + part.len).toBeLessThanOrEqual(1.6);
      }
    }
  });

  it("do nothing without a browser", () => {
    expect(() => playSound("chime")).not.toThrow();
  });
});
