import { describe, expect, it } from "vitest";

import { mockFormat } from "./exam-settings";
import { demoGroups } from "./home-demo";
import { omrLayout, rowsFor } from "./omr-sheet";
import { sectionOfCategory } from "./sample-test";

describe("the answer sheet layout", () => {
  const layout = omrLayout(mockFormat);

  it("has a column per section and a row per question of the mock format", () => {
    expect(layout.sections.map((section) => section.id)).toEqual(
      mockFormat.sections.map((section) => section.id),
    );
    expect(layout.total).toBe(
      mockFormat.sections.reduce((sum, section) => sum + section.questions, 0),
    );
    let start = 0;
    for (const [i, section] of layout.sections.entries()) {
      expect(section.start).toBe(start);
      expect(section.count).toBe(mockFormat.sections[i].questions);
      start += section.count;
    }
  });

  it("gives each question the next free row of its section", () => {
    const [verbal, quant, logic, awareness] = layout.sections;
    expect(
      rowsFor(layout, [
        "verbal",
        "verbal",
        "quantitative",
        "logical",
        "general-awareness",
      ]),
    ).toEqual([
      verbal.start,
      verbal.start + 1,
      quant.start,
      logic.start,
      awareness.start,
    ]);
  });

  it("puts the demo questions at the top of their columns", () => {
    const ids = demoGroups
      .flat()
      .map((question) => sectionOfCategory(question.category));
    const rows = rowsFor(layout, ids);
    expect(new Set(rows).size).toBe(rows.length);
    for (const [i, row] of rows.entries()) {
      const section = layout.sections.find((item) => item.id === ids[i]);
      expect(row).toBeGreaterThanOrEqual(section?.start ?? Infinity);
      expect(row).toBeLessThan((section?.start ?? 0) + 2);
    }
  });

  it("refuses a section that is missing or full", () => {
    expect(() => rowsFor(layout, ["essay"])).toThrow();
    const full = Array.from(
      { length: layout.sections[0].count + 1 },
      () => layout.sections[0].id,
    );
    expect(() => rowsFor(layout, full)).toThrow();
  });

  it("knows a sheet section for every demo category", () => {
    for (const question of demoGroups.flat()) {
      const id = sectionOfCategory(question.category);
      expect(layout.sections.some((section) => section.id === id)).toBe(true);
    }
    expect(() => sectionOfCategory("Poetry")).toThrow();
  });
});
