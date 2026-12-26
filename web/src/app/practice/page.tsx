import type { Metadata } from "next";

import { PracticeHub } from "@/components/practice/practice-hub";
import { brand } from "@/lib/brand";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Practice | " + brand.name,
  description:
    "A practice hub for section and topic study, timed drills, mixed questions, mistakes and bookmarks.",
  path: "/practice",
  noIndex: true,
});

export default function PracticePage() {
  return <PracticeHub />;
}
