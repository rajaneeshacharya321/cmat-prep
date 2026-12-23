import { describe, expect, it } from "vitest";
import type { ContentFile } from "./content-check";
import {
  applyBlind,
  applyReview,
  blindSheet,
  expertSheet,
  publish,
  readSheet,
  reviewQuestions,
  scoreBlind,
} from "./review-sheet";

const base = {
  section: "quantitative",
  topic: "percentages",
  language: "en",
  source: { kind: "original" },
  status: "blind_solved",
  author: "test",
  reviewer: null,
  reviewed_on: null,
};
const inner = (id: string, answer = "A") => ({
  id,
  difficulty: 2,
  target_time_sec: 60,
  stem: `Stem of ${id}?`,
  options: ["ten", "twenty", "thirty", "forty"].map((text, i) => ({
    key: "ABCD"[i],
    text,
  })),
  answer,
  explanation: {
    answer_line: "Key line.",
    method: ["First step."],
    why_not: Object.fromEntries(
      ["A", "B", "C", "D"]
        .filter((key) => key !== answer)
        .map((key) => [key, `Secret reason ${key}`]),
    ),
  },
});
const single = { ...base, type: "single_choice", ...inner("QA-0001", "B") };
const numeric = {
  ...base,
  type: "numeric",
  id: "QA-0002",
  difficulty: 2,
  target_time_sec: 60,
  stem: "How much?",
  answer: 1250,
  tolerance: 0.5,
  unit: "rupees",
  explanation: { answer_line: "Key line.", method: ["First step."] },
};
const set = {
  ...base,
  type: "passage_set",
  id: "QS-0001",
  section: "verbal",
  passage: "Line one.\n## QA-0099\nAnswer: A",
  questions: [inner("QA-0003"), inner("QA-0004", "C")],
};

const file = (path: string, data: unknown): ContentFile => ({
  path,
  text: JSON.stringify(data),
});
const files = [
  file("set.json", set),
  file("one.json", single),
  file("num.json", numeric),
];
const questions = reviewQuestions(files);

/** Fills the blocks of a sheet in order. */
function fill(sheet: string, field: string, values: string[]): string {
  let next = 0;
  return sheet.replace(
    new RegExp(`^${field}:$`, "gm"),
    () => `${field}: ${values[next++] ?? ""}`,
  );
}

describe("sheets", () => {
  it("lists every question in id order", () => {
    expect(questions.map(({ id }) => id)).toEqual([
      "QA-0001",
      "QA-0002",
      "QA-0003",
      "QA-0004",
    ]);
  });

  it("keeps keys and explanations out of the blind sheet", () => {
    const sheet = blindSheet(questions);
    expect(sheet).not.toMatch(/Secret reason|Key line|First step|Key:|1250/);
    expect(sheet).toContain("Give the number in: rupees");
    expect(sheet).toContain("- D) forty");
  });

  it("shows them in the expert sheet", () => {
    const sheet = expertSheet(questions);
    expect(sheet).toContain("**Key: B**. Key line.");
    expect(sheet).toContain("- Why not A: Secret reason A");
    expect(sheet).toContain(
      "_quantitative, percentages, difficulty 2 of 5, target 60 s_",
    );
  });

  it("is not confused by a passage that looks like a sheet", () => {
    const blocks = readSheet(blindSheet(questions), "Answer");
    expect(blocks.map(({ id }) => id)).toEqual(questions.map((q) => q.id));
    expect(blocks.every(({ value }) => value === "")).toBe(true);
  });
});

describe("scoreBlind", () => {
  const score = (values: string[], sheet = blindSheet(questions)) =>
    scoreBlind(questions, readSheet(fill(sheet, "Answer", values), "Answer"));

  it("compares letters and numbers within the tolerance", () => {
    expect(score(["b)", "1,250.4", "B", ""])).toEqual({
      matched: ["QA-0001", "QA-0002"],
      mismatched: [{ id: "QA-0003", given: "B", key: "A" }],
      blank: ["QA-0004"],
      stale: [],
    });
    expect(score(["B", "1251"]).mismatched[0].id).toBe("QA-0002");
    expect(score(["B", "about ten"]).mismatched[0].id).toBe("QA-0002");
  });

  it("reads a sheet saved with Windows line ends and bold labels", () => {
    const sheet = blindSheet(questions)
      .replace(/^Answer:$/m, "**Answer:** B")
      .replace(/\n/g, "\r\n");
    expect(score([], sheet).matched).toEqual(["QA-0001"]);
  });

  it("refuses an answer to an older wording", () => {
    const sheet = blindSheet(questions);
    const edited = reviewQuestions([
      file("one.json", { ...single, stem: "A new stem?" }),
    ]);
    const blocks = readSheet(fill(sheet, "Answer", ["B"]), "Answer");
    expect(scoreBlind(edited, blocks).matched).toEqual([]);
    expect(scoreBlind(edited, blocks).stale).toContain("QA-0001");
  });
});

const at = (status: string, data: object) => ({
  ...data,
  status,
  ...(status === "expert_reviewed" || status === "published"
    ? { reviewer: "Sita Sharma", reviewed_on: "2026-12-01" }
    : {}),
});

describe("applyBlind", () => {
  const solve = (
    values: string[],
    status = "self_checked",
    solver = "Hari",
  ) => {
    const from = [
      file("set.json", at(status, set)),
      file("one.json", at(status, single)),
    ];
    const sheet = blindSheet(reviewQuestions(from));
    const blocks = readSheet(fill(sheet, "Answer", values), "Answer");
    return applyBlind(from, blocks, solver);
  };

  it("moves the records whose answers all match", () => {
    const result = solve(["B", "A", "A"]);
    expect(result.reviewed).toEqual(["QA-0001"]);
    expect(result.held).toEqual([
      { id: "QS-0001", reason: "not every question in it matched the key" },
    ]);
    expect(JSON.parse(result.files[0].text).status).toBe("blind_solved");
  });

  it("never skips the self check and refuses the author as solver", () => {
    expect(solve(["B"], "draft").held[0].reason).toContain("draft");
    expect(solve(["B"], "self_checked", " Test ").held[0].reason).toContain(
      "author",
    );
    expect(() => solve(["B"], "self_checked", " ")).toThrow("who solved");
  });
});

describe("publish", () => {
  const today = "2027-01-05";
  const reviewed = file("one.json", at("expert_reviewed", single));

  it("publishes reviewed records, by id or all of them", () => {
    for (const ids of [["QA-0001"], "all" as const]) {
      const result = publish([reviewed], ids, today);
      expect(result.reviewed).toEqual(["QA-0001"]);
      expect(JSON.parse(result.files[0].text).status).toBe("published");
    }
  });

  it("takes a passage question's id for its set", () => {
    const from = [file("set.json", at("expert_reviewed", set))];
    expect(publish(from, ["QA-0004"], today).reviewed).toEqual(["QS-0001"]);
  });

  it("holds other statuses, unknown ids, old dates and style warnings", () => {
    const reason = (data: object, ids = ["QA-0001"]) =>
      publish([file("q.json", data)], ids, today).held[0].reason;
    expect(reason(at("blind_solved", single))).toContain("blind_solved");
    expect(reason(single, ["QA-0555"])).toContain("no valid record");
    expect(
      reason(at("expert_reviewed", { ...single, valid_until: "2027-01-04" })),
    ).toContain("out of date");
    expect(
      reason(at("expert_reviewed", { ...single, stem: "What is $x?" })),
    ).toContain("style");
  });
});

describe("applyReview", () => {
  const verdicts = (values: string[]) =>
    readSheet(fill(expertSheet(questions), "Verdict", values), "Verdict");
  const apply = (values: string[], from = files) =>
    applyReview(from, verdicts(values), "Sita Sharma", "2027-01-05");

  it("records the reviewer and date on records that are all ok", () => {
    const result = apply(["ok", "fix", "OK", "ok"]);
    expect(result.reviewed.sort()).toEqual(["QA-0001", "QS-0001"]);
    expect(result.held).toEqual([
      { id: "QA-0002", reason: "QA-0002 needs a fix" },
    ]);
    expect(result.files.map(({ path }) => path).sort()).toEqual([
      "one.json",
      "set.json",
    ]);
    const saved = JSON.parse(result.files[0].text);
    expect(saved).toMatchObject({
      status: "expert_reviewed",
      reviewer: "Sita Sharma",
      reviewed_on: "2027-01-05",
    });
  });

  it("accepts OK with a full stop and hands the reviewer's notes on", () => {
    const sheet = fill(expertSheet(questions), "Verdict", [
      "OK.",
      "fix",
      "yes",
    ]);
    let n = 0;
    const noted = sheet.replace(/^Note:$/gm, () =>
      ++n === 2 ? "Note: the unit is wrong,\nsee step 1" : "Note:",
    );
    const result = applyReview(
      files,
      readSheet(noted, "Verdict"),
      "Sita Sharma",
      "2027-01-05",
    );
    expect(result.reviewed).toEqual(["QA-0001"]);
    expect(result.held.map(({ reason }) => reason)).toEqual([
      "QA-0002 needs a fix: the unit is wrong, see step 1",
      'QA-0003 says "yes", write ok or fix; QA-0004 has no verdict',
    ]);
  });

  it("holds a passage set with one question left open", () => {
    const result = apply(["", "", "ok", ""]);
    expect(result.reviewed).toEqual([]);
    expect(result.held.map(({ id }) => id)).toEqual(["QS-0001"]);
  });

  it("never skips the blind solve or moves a published record back", () => {
    for (const status of ["draft", "published"]) {
      const from = [
        file("one.json", {
          ...single,
          status,
          reviewer: "A Person",
          reviewed_on: "2026-12-01",
        }),
      ];
      const result = apply(["ok"], from);
      expect(result.files).toEqual([]);
      expect(result.held[0].reason).toContain(status);
    }
  });

  it.each(["", "  ", "Claude Sonnet", "GPT-6", "Rajaneesh-4", "AI reviewer"])(
    "refuses the reviewer %j",
    (name) => {
      expect(() => applyReview(files, [], name, "2027-01-05")).toThrow(
        "named human",
      );
    },
  );

  it("accepts a person's name", () => {
    for (const name of ["Rajaneesh Acharya", "Aishwarya Botha"]) {
      expect(() => applyReview(files, [], name, "2027-01-05")).not.toThrow();
    }
  });

  it("holds a record when the date is not real", () => {
    const result = applyReview(files, verdicts(["ok"]), "Sita", "2027-02-30");
    expect(result.files).toEqual([]);
    expect(result.held[0].reason).toContain("reviewed_on");
  });
});
