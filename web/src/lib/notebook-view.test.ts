import { describe, expect, it } from "vitest";

import type { Mistake } from "./mistake-notebook";
import { notebookLine, notebookView } from "./notebook-view";

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();
const entry = (id: string, dueAt: number): Mistake => ({
  id,
  category: "Verbal",
  misses: 1,
  step: 0,
  dueAt,
});
const known = new Set(["a", "b", "c"]);

describe("notebook on the desk", () => {
  it("splits due from waiting and drops questions that are gone", () => {
    const view = notebookView(
      [entry("a", at(22)), entry("b", at(25)), entry("gone", at(1))],
      known,
      at(23),
    );
    expect(view.due.map((item) => item.id)).toEqual(["a"]);
    expect(view).toMatchObject({ later: 1, nextAt: at(25) });
    expect(notebookLine(view, at(23))).toBe("1 question to review now.");
  });

  it("says when the next one comes, by calendar day", () => {
    const line = (dueAt: number) =>
      notebookLine(notebookView([entry("a", dueAt)], known, at(23)), at(23));
    expect(line(at(23, 20))).toContain("1 waiting, the next one later today.");
    expect(line(at(24, 1))).toContain("the next one tomorrow.");
    expect(line(at(26, 1))).toContain("the next one in 3 days.");
  });

  it("explains itself when empty", () => {
    const view = notebookView([], known, at(23));
    expect(view).toEqual({ due: [], later: 0, nextAt: null });
    expect(notebookLine(view, at(23))).toContain("come back here");
  });
});
