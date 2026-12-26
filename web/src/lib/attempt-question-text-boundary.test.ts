import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../components/exam/exam-runner.tsx", import.meta.url)),
  "utf8",
);

describe("active question MathText boundary", () => {
  it("keeps plain text out of the lazy math renderer", () => {
    expect(source).toContain('text.includes("\\\\(")');
    expect(source).toContain('text.includes("\\\\[")');
    expect(source).toContain(
      '<span className="whitespace-pre-wrap">{text}</span>',
    );
    expect(source).toContain("<MathText text={text} />");
  });

  it("uses the boundary for both stems and options", () => {
    expect(source).toContain("<QuestionText text={q.stem} />");
    expect(source).toContain("<QuestionText text={option} />");
    expect(source).not.toContain("<MathText text={q.stem} />");
    expect(source).not.toContain("<MathText text={option} />");
  });
});
