import { describe, expect, it } from "vitest";
import { checkContentFiles } from "./content-check";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";

const file = (path: string, value: unknown) => ({
  path,
  text: JSON.stringify(value),
});

const messagesOf = (files: { path: string; text: string }[]) =>
  checkContentFiles(files).problems.map((problem) => problem.message);

describe("content check", () => {
  it("passes good files, including a file that holds a list", () => {
    const report = checkContentFiles([
      file("one.json", goodChoice()),
      file("many.json", [goodNumeric(), goodPassageSet()]),
    ]);
    expect(report).toEqual({ files: 2, records: 3, problems: [] });
  });

  it("reports text that is not JSON", () => {
    const messages = messagesOf([{ path: "broken.json", text: "{ nope" }]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^not valid JSON/);
  });

  it("reads a file that starts with a byte order mark", () => {
    const text = `\uFEFF${JSON.stringify(goodChoice())}`;
    expect(messagesOf([{ path: "bom.json", text }])).toEqual([]);
  });

  it("names the file a bad record came from", () => {
    const record = goodChoice();
    record.explanation.method = [];
    expect(checkContentFiles([file("bad.json", record)]).problems).toEqual([
      {
        path: "bad.json",
        message: "explanation.method: a method of 1 to 5 steps is required",
      },
    ]);
  });

  it("reports an id used twice, across files and inside a passage set", () => {
    const again = goodNumeric();
    again.id = "QA-9001";
    const set = goodPassageSet();
    set.questions[1].id = set.questions[0].id;
    const messages = messagesOf([
      file("a.json", goodChoice()),
      file("b.json", again),
      file("c.json", set),
    ]);
    expect(messages).toContain("id QA-9001 is already used in a.json");
    expect(messages).toContain("id QA-9003 is already used in c.json");
  });

  it("reports a repeat even when case and punctuation differ", () => {
    const repeat = goodChoice();
    repeat.id = "QA-9100";
    repeat.stem = repeat.stem.toUpperCase().replace("?", " ??");
    expect(
      messagesOf([file("a.json", goodChoice()), file("b.json", repeat)]),
    ).toContain("this question repeats one in a.json");
  });

  it("keeps questions apart when their options or a math sign differ", () => {
    const otherOptions = goodChoice();
    otherOptions.id = "QA-9101";
    otherOptions.options[0].text = "10%";
    const plus = goodNumeric();
    plus.id = "QA-9102";
    plus.stem = "What is 6 + 3?";
    const minus = goodNumeric();
    minus.id = "QA-9103";
    minus.stem = "What is 6 - 3?";
    expect(
      messagesOf([
        file("a.json", goodChoice()),
        file("b.json", otherOptions),
        file("c.json", [plus, minus]),
      ]),
    ).toEqual([]);
  });
});
