import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("general-awareness");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("general-awareness").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/general-awareness",
  noIndex: !isPublished(guide),
});

export default function GeneralAwarenessPage() {
  return <GuidePage guide={guide} />;
}
