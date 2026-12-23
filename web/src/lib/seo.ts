import type { Metadata } from "next";
import { brand } from "@/lib/brand";

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

function parseSiteUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.hostname !== "localhost") {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

export const siteUrl = parseSiteUrl(configuredSiteUrl);

type PageMetadataInput = {
  title: string;
  description: string;
  /** Leave out where pages inherit the metadata: a canonical URL must not spread. */
  path?: string;
  noIndex?: boolean;
};

const shareImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: `${brand.name}: CMAT preparation for Nepal`,
};

export function createPageMetadata({
  title,
  description,
  path,
  noIndex = false,
}: PageMetadataInput): Metadata {
  const canonical =
    siteUrl && path ? new URL(path, siteUrl).toString() : undefined;

  return {
    title,
    description,
    ...(canonical ? { alternates: { canonical } } : {}),
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title,
      description,
      type: "website",
      ...(canonical ? { url: canonical } : {}),
      // Setting openGraph drops the size and alt text of opengraph-image.tsx.
      images: [shareImage],
      siteName: brand.name,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [shareImage],
    },
  };
}

export function createWebsiteJsonLd(): Record<string, unknown> | null {
  if (!siteUrl) return null;

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: brand.name,
    url: siteUrl.toString(),
    description:
      "A developing CMAT preparation resource for students in Nepal.",
  };
}

export function serializeJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
