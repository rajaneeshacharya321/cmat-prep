import type { Metadata } from "next";
import { GuidePage } from "@/components/guides/guide-page";
import { brand } from "@/lib/brand";
import { findGuide, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

const guide = findGuide("mistake-notebook");

export const metadata: Metadata = createPageMetadata({
  title: `${findGuide("mistake-notebook").title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/mistake-notebook",
  noIndex: !isPublished(guide),
});

export default function MistakeNotebookPage() {
  return <GuidePage guide={guide} />;
}
