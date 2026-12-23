import type { Metadata } from "next";
import Link from "next/link";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { guides, isPublished } from "@/lib/guides";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: `Study guides | ${brand.name}`,
  description:
    "Short guides on how to study, revise and work through questions.",
  path: "/guides",
  noIndex: !guides.some(isPublished),
});

export default function GuidesPage() {
  return (
    <>
      <SiteChrome current="guide" />
      <main className="mx-auto w-full max-w-3xl px-6 py-16">
        <h1 className="text-4xl font-semibold tracking-tight">Study guides</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          How to study, revise and work through questions.
        </p>
        <ul className="mt-10 space-y-3">
          {guides.map((guide) => (
            <li key={guide.slug}>
              <Link
                className="block rounded-xl border p-5"
                href={`/guides/${guide.slug}`}
              >
                <span className="font-semibold">{guide.title}</span>
                {isPublished(guide) ? null : (
                  <span className="ml-2 text-xs text-muted-foreground">
                    Draft
                  </span>
                )}
                <span className="mt-1 block text-sm text-muted-foreground">
                  {guide.summary}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
