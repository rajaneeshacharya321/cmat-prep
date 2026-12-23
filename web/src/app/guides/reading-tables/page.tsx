import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("reading-tables");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("reading-tables").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/reading-tables",
  noIndex: !isPublished(guide),
});

export default function ReadingTablesPage() {
  return <GuidePage guide={guide} />;
}
