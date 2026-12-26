import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import BookmarksPage, { metadata } from "@/app/bookmarks/page";
import { BookmarkList } from "./bookmark-list";

describe("student bookmarks page", () => {
  it("is private and presents a loading state before reading account data", () => {
    expect(metadata.robots).toEqual({ index: false });
    const html = renderToStaticMarkup(createElement(BookmarkList));
    expect(html).toContain("Loading your saved questions");
  });

  it("uses the shared private student navigation and labels the page", () => {
    const html = renderToStaticMarkup(createElement(BookmarksPage));
    expect(html).toContain("Saved questions");
    expect(html).toContain('href="/tests"');
  });
});
