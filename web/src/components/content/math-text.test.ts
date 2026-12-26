import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MathText } from "./math-text";

describe("MathText", () => {
  it("renders accessible KaTeX MathML for inline and display expressions", () => {
    const html = renderToStaticMarkup(
      createElement(MathText, {
        text: "Use \\(x^2\\), then \\[\\frac{1}{2}\\].",
      }),
    );
    expect(html).toContain("katex-mathml");
    expect(html).toContain("<math");
    expect(html).toContain("katex-display");
    expect(html).toContain("Use ");
  });

  it("keeps malformed expressions as visible literal text", () => {
    const html = renderToStaticMarkup(
      createElement(MathText, { text: "Bad: \\(\\frac{1}{\\)" }),
    );
    expect(html).toContain("Bad:");
    expect(html).toContain("\\(\\frac{1}{\\)");
    expect(html).not.toContain("katex-mathml");
  });
});
