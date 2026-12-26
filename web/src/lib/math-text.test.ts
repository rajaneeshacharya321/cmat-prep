import { describe, expect, it } from "vitest";
import { mathSegments } from "./math-text";

describe("mathSegments", () => {
  it("renders inline mathematics and preserves surrounding text", () => {
    const segments = mathSegments("Solve \\(x^2 + 1\\) now.");
    expect(segments).toHaveLength(3);
    expect(segments[0]).toEqual({ kind: "text", value: "Solve " });
    expect(segments[1]).toMatchObject({ kind: "math", display: false });
    expect(segments[1].kind === "math" && segments[1].html).toContain("katex");
    expect(segments[2]).toEqual({ kind: "text", value: " now." });
  });

  it("renders display mathematics", () => {
    const [segment] = mathSegments("\\[\\frac{1}{2}\\]");
    expect(segment).toMatchObject({ kind: "math", display: true });
  });

  it("keeps malformed expressions readable as literal text", () => {
    const segments = mathSegments("Before \\(\\frac{1}{\\) after");
    expect(segments[0]).toEqual({ kind: "text", value: "Before " });
    expect(segments[1].kind).toBe("text");
    expect(segments[2]).toEqual({ kind: "text", value: " after" });
  });

  it("does not allow trusted HTML commands or executable markup", () => {
    const blockedLink = mathSegments("\\(\\href{javascript:alert(1)}{open}\\)");
    const blockedHtml = mathSegments("\\(\\htmlClass{evil}{x}\\)");
    expect(blockedLink[0].kind).toBe("math");
    expect(blockedHtml[0].kind).toBe("math");
    const output = JSON.stringify([blockedLink, blockedHtml]);
    expect(output).not.toMatch(/<script|<a\\b|href=/i);
    expect(output).not.toContain('class="evil"');
  });

  it("caps work on oversized input without dropping the original text", () => {
    const value = "x".repeat(20_050);
    const segments = mathSegments(value);
    expect(segments.map((segment) => segment.value).join("")).toBe(value);
  });
});
