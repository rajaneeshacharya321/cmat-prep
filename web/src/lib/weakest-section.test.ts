import { describe, expect, it } from "vitest";
import { sectionSummaries } from "./review-summary";
import { weakestSections } from "./weakest-section";

const marking = { marksPerCorrect: 1, marksLostPerWrong: 0 };

describe("weakestSections", () => {
  it("names every section tied for lowest", () => {
    const summaries = sectionSummaries(
      [
        { section: "verbal", outcome: "right" },
        { section: "logical", outcome: "wrong" },
        { section: "quantitative", outcome: "blank" },
      ],
      marking,
    );
    expect(weakestSections(summaries)).toEqual(["logical", "quantitative"]);
  });

  it("names none when everything is right or there is nothing", () => {
    const summaries = sectionSummaries(
      [{ section: "verbal", outcome: "right" }],
      marking,
    );
    expect(weakestSections(summaries)).toEqual([]);
    expect(weakestSections([])).toEqual([]);
  });
});
