import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PracticeHub } from "./practice-hub";

describe("practice hub", () => {
  const html = renderToStaticMarkup(createElement(PracticeHub));

  it("offers the practice modes that exist", () => {
    for (const mode of [
      "Learn",
      "Timed drill",
      "Mixed practice",
      "Mistakes only",
      "Bookmarks",
    ]) {
      expect(html).toContain(mode);
    }
    expect(html).toContain('href="/mistakes"');
    expect(html).toContain('href="/bookmarks"');
  });

  it("serves no question or key in the page itself", () => {
    expect(html).toContain("Loading practice");
    expect(html).not.toContain("QA-0001");
    expect(html).not.toContain("answer_key");
  });
});
