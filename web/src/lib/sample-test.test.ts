import { describe, expect, it } from "vitest";
import {
  formatClock,
  paletteState,
  samplePaper,
  sectionOfCategory,
} from "./sample-test";

describe("sample test screen", () => {
  it("asks six different questions in each of the four sheet sections", () => {
    const sections = samplePaper.map((q) => sectionOfCategory(q.category));
    expect(samplePaper).toHaveLength(40);
    expect(sections).toEqual(
      [...new Set(sections)].flatMap((s) => Array(10).fill(s)),
    );
    expect(new Set(samplePaper.map((q) => q.prompt)).size).toBe(40);
    for (const q of samplePaper) expect(new Set(q.options).size).toBe(4);
  });

  it("shows a mark over an answer, and an answer over a visit", () => {
    expect(paletteState(true, 1, true)).toBe("marked");
    expect(paletteState(true, 0, false)).toBe("done");
    expect(paletteState(true, null, false)).toBe("open");
    expect(paletteState(false, null, false)).toBe("new");
  });

  it("keeps the demo sample paper free of explicit math delimiters", () => {
    const text = samplePaper
      .flatMap((question) => [question.prompt, ...question.options])
      .join("\n");
    expect(text).not.toMatch(/\\\(|\\\[/);
  });

  it("formats the clock", () => {
    expect(formatClock(432)).toBe("7:12");
    expect(formatClock(-3)).toBe("0:00");
  });
});
