import type { Metadata } from "next";
import { SampleTest } from "@/components/test/sample-test";
import { brand } from "@/lib/brand";
import { createPageMetadata } from "@/lib/seo";

// The page students are most likely to share, so it has its own link preview.
// No path: it is noindex and claims no canonical address.
export const metadata: Metadata = {
  ...createPageMetadata({
    title: `Sample test | ${brand.name}`,
    description:
      "Try the practice test screen with a short sample test. No account needed.",
  }),
  robots: { index: false },
};

export default function Page() {
  return <SampleTest />;
}
