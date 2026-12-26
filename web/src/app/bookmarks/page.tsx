import type { Metadata } from "next";

import { BookmarkList } from "@/components/history/bookmark-list";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Saved questions | ${brand.name}`,
  robots: { index: false },
};

export default function BookmarksPage() {
  return (
    <>
      <SiteChrome current="tests" />
      <main className="xm">
        <h1>Saved questions</h1>
        <p>
          Questions you bookmarked from finished tests, with their explanations.
        </p>
        <BookmarkList />
      </main>
    </>
  );
}
