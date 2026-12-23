import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("logical-reasoning");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("logical-reasoning").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/logical-reasoning",
  noIndex: !isPublished(guide),
});

export default function LogicalReasoningPage() {
  return <GuidePage guide={guide} />;
}
