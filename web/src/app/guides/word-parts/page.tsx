import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("word-parts");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("word-parts").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/word-parts",
  noIndex: !isPublished(guide),
});

export default function WordPartsPage() {
  return <GuidePage guide={guide} />;
}
