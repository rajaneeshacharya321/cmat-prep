import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("timed-practice");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("timed-practice").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/timed-practice",
  noIndex: !isPublished(guide),
});

export default function TimedPracticePage() {
  return <GuidePage guide={guide} />;
}
