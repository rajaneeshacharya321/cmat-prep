import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Sheet } from "@/lib/desk";
import { ReadinessCard } from "./readiness-card";

const sheet = (score: number, total = 20): Sheet => ({
  at: 0,
  score,
  total,
  weakest: null,
});

const render = (sheets: Sheet[]) =>
  renderToStaticMarkup(createElement(ReadinessCard, { sheets }));

describe("ReadinessCard", () => {
  it("shows the minimum and no number when there is no practice", () => {
    const html = render([]);
    expect(html).toContain("at least 3 valid sheets and 50 questions");
    expect(html).toContain("3 more sheets and 50 more questions");
    expect(html).not.toMatch(/\d+–\d+%/);
    expect(html).toContain('data-ready="false"');
  });

  it("still withholds a range when the question minimum is met but the sheet minimum is not", () => {
    const html = render([sheet(8, 20), sheet(7, 20)]);
    expect(html).toContain("1 more sheet");
    expect(html).not.toMatch(/\d+–\d+%/);
  });

  it("explains when there are enough sheets but not enough questions", () => {
    const html = render([sheet(5, 10), sheet(5, 10), sheet(5, 10)]);
    expect(html).toContain("20 more questions");
    expect(html).not.toMatch(/\d+–\d+%/);
  });

  it("shows the range at exactly three sheets and fifty questions", () => {
    const html = render([sheet(10, 20), sheet(10, 20), sheet(5, 10)]);
    expect(html).toMatch(/\d+–\d+%/);
    expect(html).toContain("3 recent sheets");
    expect(html).toContain("50 questions");
  });

  it("shows the Wilson range only after both minimums are met", () => {
    const html = render([sheet(12), sheet(9), sheet(15)]);
    expect(html).toMatch(/\d+–\d+%/);
    expect(html).toContain("90% Wilson interval");
    expect(html).toContain("3 recent sheets");
    expect(html).toContain("60 questions");
    expect(html).toContain("not a predicted CMAT score");
    expect(html).toContain('data-ready="true"');
  });
});
