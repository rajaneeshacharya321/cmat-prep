import type { Metadata } from "next";
import { HomePage } from "@/components/home/home-page";
import { brand } from "@/lib/brand";
import {
  createPageMetadata,
  createWebsiteJsonLd,
  serializeJsonLd,
} from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: `${brand.name} | CMAT preparation for Nepal`,
  description:
    "A developing CMAT preparation resource for students in Nepal, with practice and mock-test tools taking shape.",
  path: "/",
});

export default function Home() {
  const websiteJsonLd = createWebsiteJsonLd();

  return (
    <>
      {websiteJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
        />
      ) : null}
      <HomePage />
    </>
  );
}
