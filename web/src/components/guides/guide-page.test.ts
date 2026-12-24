import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { GuidePage } from "./guide-page";
import { findGuide } from "@/lib/guides";

vi.mock("@/components/look/site-chrome", () => ({
  SiteChrome: () => null,
}));

describe("GuidePage rendered markup", () => {
  it("renders a semantic heading hierarchy and a visible draft notice", () => {
    const html = renderToStaticMarkup(
      createElement(GuidePage, { guide: findGuide("mental-maths") }),
    );

    expect(html).toMatch(/<main\b/);
    expect(html).toMatch(/<h1\b[^>]*>Faster arithmetic<\/h1>/);
    expect(html.match(/<h2\b/g)).toHaveLength(5);
    expect(html).toContain("Draft: nobody has checked this guide yet.");
  });

  it("renders one distinct native disclosure label for each worked example", () => {
    const guide = findGuide("mental-maths");
    const html = renderToStaticMarkup(createElement(GuidePage, { guide }));
    const summaries = [
      ...html.matchAll(/<summary\b[^>]*>(.*?)<\/summary>/g),
    ].map((match) => match[1]);
    const examples = guide.sections.flatMap(
      (section) => section.examples ?? [],
    );
    const expected = examples.map(
      (example) => `Show working for: ${example.question}`,
    );

    expect(html.match(/<details\b/g)).toHaveLength(examples.length);
    expect(summaries).toEqual(expected);
    expect(new Set(summaries).size).toBe(examples.length);
    for (const example of examples) {
      expect(html).toContain(example.method);
      expect(html).toContain(`Answer: ${example.answer}`);
    }
  });

  it("renders a print-only answer section with all worked examples", () => {
    const guide = findGuide("mental-maths");
    const html = renderToStaticMarkup(createElement(GuidePage, { guide }));

    expect(html).toMatch(
      /<section class="mt-12 hidden border-t pt-6 print:block">[\s\S]*?<h2 class="text-xl font-semibold">Answers<\/h2>/,
    );
    for (const example of guide.sections.flatMap(
      (section) => section.examples ?? [],
    )) {
      expect(html).toContain(example.method);
      expect(html).toContain(`Answer: ${example.answer}`);
    }
  });
});
