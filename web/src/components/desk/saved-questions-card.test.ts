import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SavedQuestionsCard } from "./saved-questions-card";

describe("SavedQuestionsCard", () => {
  it("links the desk to the existing saved-question list", () => {
    const html = renderToStaticMarkup(createElement(SavedQuestionsCard));
    expect(html).toContain("Questions you bookmark");
    expect(html).toContain('href="/history"');
    expect(html).toContain("View saved questions");
  });
});
