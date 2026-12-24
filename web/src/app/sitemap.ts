import type { MetadataRoute } from "next";
import { guides, isPublished } from "@/lib/guides";
import { siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteUrl) return [];

  // A guide is listed only once a person has checked it (D-018).
  const published = guides.filter(isPublished);
  const paths = published.length
    ? ["/guides", ...published.map((guide) => `/guides/${guide.slug}`)]
    : [];

  return [
    {
      url: siteUrl.toString(),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: new URL("/privacy", siteUrl).toString(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    ...paths.map((path) => ({
      url: new URL(path, siteUrl).toString(),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
