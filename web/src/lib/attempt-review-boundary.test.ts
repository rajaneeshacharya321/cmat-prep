import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(
    new URL("../components/exam/attempt-review.tsx", import.meta.url),
  ),
  "utf8",
);

describe("attempt review MathText boundary", () => {
  it("loads KaTeX only for strings containing explicit math delimiters", () => {
    expect(source).toContain('text.includes("\\\\(")');
    expect(source).toContain('text.includes("\\\\[")');
    expect(source).toContain("<MathText text={text} />");
    expect(source).toContain("const MathText = dynamic(");
  });

  it("routes every review text field through the conditional boundary", () => {
    for (const field of [
      "q.stem",
      "option",
      "why.answer_line",
      "step",
      "why.shortcut",
      "why.trap",
    ]) {
      expect(source).toContain(`<ReviewText text={${field}} />`);
    }
    expect(source).not.toContain("<MathText text={q.stem} />");
    expect(source).not.toContain("<MathText text={option} />");
  });
});

describe("attempt review disclosure rendering", () => {
  it("mounts explanation bodies only while their native disclosure is open", () => {
    expect(source).toContain("function ReviewDetails");
    expect(source).toContain(
      "onToggle={(event) => setOpen(event.currentTarget.open)}",
    );
    expect(source).toContain("{open ? (");
    expect(source).toContain("<ReviewDetails why={why} />");
  });
});

describe("attempt review bookmark hydration", () => {
  it("batches paginated saved-question state into one render update", () => {
    const loadBody = source.match(
      /async function load\(\) \{([\s\S]*?)\n    \}/,
    )?.[1];

    if (!loadBody) {
      throw new Error("Expected bookmark load() body in AttemptReview");
    }

    expect(loadBody).toBeDefined();
    expect(loadBody).toContain("const loaded = new Set<string>()");
    expect(loadBody).toContain("for (const bookmark of page.value.items)");
    expect(loadBody).toContain(
      "setSaved((all) => new Set([...all, ...loaded]))",
    );
    expect(loadBody.match(/setSaved\(/g)).toHaveLength(1);
  });
});
