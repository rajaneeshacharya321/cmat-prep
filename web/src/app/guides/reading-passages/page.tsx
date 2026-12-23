import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("reading-passages");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("reading-passages").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/reading-passages",
  noIndex: !isPublished(guide),
});

export default function ReadingPassagesPage() {
  return <GuidePage guide={guide} />;
}
