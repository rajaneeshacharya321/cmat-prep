import { describe, expect, it } from "vitest";
import { checkContentStyle } from "./content-style";

const WHY = { B: "adds instead", C: "stops early", D: "halves twice" };

function question(
  change: {
    options?: string[];
    answer?: "A" | "B" | "C" | "D";
    stem?: string;
    why_not?: Record<string, string>;
  } = {},
) {
  const answer = change.answer ?? "A";
  const wrong = ["A", "B", "C", "D"].filter((key) => key !== answer);
  return {
    id: "QA-9001",
    type: "single_choice",
    section: "quantitative",
    topic: "percentages",
    language: "en",
    source: { kind: "original" },
    status: "draft",
    author: "test",
    reviewer: null,
    reviewed_on: null,
    difficulty: 2,
    target_time_sec: 60,
    stem: change.stem ?? "What is half of 20?",
    options: (change.options ?? ["10", "40", "18", "22"]).map((text, i) => ({
      key: "ABCD"[i],
      text,
    })),
    answer,
    explanation: {
      answer_line: "Ten.",
      method: ["Divide by two."],
      why_not:
        change.why_not ??
        Object.fromEntries(wrong.map((key, i) => [key, Object.values(WHY)[i]])),
    },
  };
}

const check = (data: unknown) =>
  checkContentStyle([{ path: "q.json", text: JSON.stringify(data) }]);
const messages = (data: unknown) => check(data).map(({ message }) => message);

describe("checkContentStyle", () => {
  it("says nothing about a clean question", () => {
    expect(check(question())).toEqual([]);
  });

  it.each([
    "All of the above",
    "None of these",
    "Both A and B",
    "Neither C nor D",
  ])("reports the catch-all option %s", (text) => {
    expect(messages(question({ options: ["10", "40", "18", text] }))).toEqual([
      expect.stringContaining("option D points at other options"),
    ]);
  });

  it("does not take ordinary words for a catch-all", () => {
    const options = ["Both of them left", "All the time", "None", "Neither"];
    expect(check(question({ options }))).toEqual([]);
  });

  it("reports a right option that is much longer than the others", () => {
    const long = "A promise by a bank to pay the seller on time";
    expect(
      messages(question({ options: [long, "A loan", "A tax", "A share"] })),
    ).toEqual([expect.stringContaining("much longer")]);
    expect(
      check(question({ answer: "B", options: [long, "A", "B", "C"] })),
    ).toEqual([]);
  });

  it.each([
    ["0.5", "1/2"],
    ["1,200", "1200"],
    ["25%", "25.0%"],
  ])("reports %s and %s as the same number", (first, second) => {
    expect(messages(question({ options: [first, second, "7", "9"] }))).toEqual([
      expect.stringContaining("options A and B are the same number"),
    ]);
  });

  it("keeps 25% apart from 25, and ratios apart", () => {
    expect(check(question({ options: ["25%", "25", "1:2", "2:4"] }))).toEqual(
      [],
    );
  });

  it("reports the same why_not twice", () => {
    const why_not = { B: "Wrong sum.", C: "wrong sum.", D: "Other." };
    expect(messages(question({ why_not }))).toEqual([
      "why_not B and C say the same thing",
    ]);
  });

  it.each([
    ["The price is 33â…“%.", "broken characters"],
    ["Itâ€™s half.", "broken characters"],
    ["What is half of 20? ", "space or line break"],
    ["What is $x + 1?", "unmatched $"],
  ])("reports the stem %j", (stem, expected) => {
    expect(messages(question({ stem }))).toEqual([
      expect.stringContaining(expected),
    ]);
  });

  it("accepts Nepali text, paired $ and an escaped $", () => {
    expect(check(question({ stem: "आधा $x$ भनेको \\$5 हो?" }))).toEqual([]);
  });

  it("reports a long stem asked twice, but not a short one", () => {
    const stem =
      "A shop buys a pen for 40 and sells it for 50. What is the profit percentage?";
    const twice = [
      question({ stem }),
      question({
        stem: `${stem} `.toUpperCase(),
        options: ["1", "2", "3", "4"],
      }),
    ];
    expect(messages(twice)).toContainEqual(
      expect.stringContaining("asks the same text as QA-9001"),
    );
    expect(check([question(), question()])).toEqual([]);
  });

  it("names the question inside a passage set and the place in a list", () => {
    const one = question({ options: ["10", "40", "18", "None of these"] });
    expect(check([question(), one])[0].path).toBe("q.json [1]");

    const inner = (id: string, options: string[]) => {
      const { difficulty, target_time_sec, stem, explanation, answer } =
        question({ options });
      return {
        id,
        difficulty,
        target_time_sec,
        stem,
        explanation,
        answer,
        options: options.map((text, i) => ({ key: "ABCD"[i], text })),
      };
    };
    const set = {
      id: "QS-9001",
      type: "passage_set",
      section: "verbal",
      topic: "reading",
      language: "en",
      source: { kind: "original" },
      status: "draft",
      author: "test",
      reviewer: null,
      reviewed_on: null,
      passage: "A short passage.",
      questions: [
        inner("QA-9001", ["1", "2", "3", "4"]),
        inner("QA-9002", ["1", "2", "3", "None of these"]),
      ],
    };
    expect(check(set).map(({ path }) => path)).toEqual(["q.json QA-9002"]);
  });

  it("reports guessable letters and lengths only over a whole set", () => {
    const options = ["longest", "a", "b", "c"];
    const many = (count: number) =>
      Array.from({ length: count }, () => question({ options }));
    expect(check(many(19))).toEqual([]);
    const all = messages(many(20));
    expect(all[0]).toContain("longest one in 20 of 20");
    expect(all.slice(1)).toEqual([
      expect.stringContaining("answer is A in 20"),
      expect.stringContaining("answer is B in 0"),
      expect.stringContaining("answer is C in 0"),
      expect.stringContaining("answer is D in 0"),
    ]);
  });

  it("skips files and records that content:check already rejects", () => {
    expect(checkContentStyle([{ path: "x.json", text: "{" }])).toEqual([]);
    expect(check({ type: "single_choice", stem: " " })).toEqual([]);
  });
});
