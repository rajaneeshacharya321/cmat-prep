import type { Metadata } from "next";
import Link from "next/link";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { createPageMetadata } from "@/lib/seo";

// Draft layout template: not linked from anywhere, not in the sitemap, noindex.
// It is a static route on purpose: any other /guides/... URL gets a real 404.
// When a guide is verified (T-003), copy this folder to guides/<slug>/ and fill in
// the three fields below; do not add a dynamic [slug] route that streams a 200.
const guide = {
  title: "Guide template",
  summary:
    "This is an unpublished layout template. Replace it only after the guide has been researched and reviewed.",
  lastVerified: null as string | null,
  sourceUrl: null as string | null,
};

export const metadata: Metadata = createPageMetadata({
  title: `${guide.title} | ${brand.name}`,
  description: guide.summary,
  path: "/guides/template",
  noIndex: true,
});

export default function GuideTemplatePage() {
  return (
    <>
      <SiteChrome current="guide" />
      <main className="mx-auto w-full max-w-3xl px-6 py-16">
        <Link className="text-sm underline underline-offset-4" href="/">
          Back to {brand.name}
        </Link>
        <p className="mt-12 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Draft template · not published
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">
          {guide.title}
        </h1>
        <p className="mt-5 text-lg text-muted-foreground">{guide.summary}</p>
        <section className="mt-10 rounded-xl border p-6">
          <h2 className="text-sm font-semibold">Verification record</h2>
          <dl className="mt-4 grid gap-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Last verified</dt>
              <dd className="mt-1">
                {guide.lastVerified ?? "Not verified — add a date after review"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Source</dt>
              <dd className="mt-1">
                {guide.sourceUrl ? (
                  <a
                    className="underline underline-offset-4"
                    href={guide.sourceUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open source
                  </a>
                ) : (
                  "No source added — publication is blocked until one is recorded"
                )}
              </dd>
            </div>
          </dl>
        </section>
        <p className="mt-8 text-sm text-muted-foreground">
          No exam guidance is provided on this placeholder page. Add only
          content supported by an authoritative source and complete the review
          before publishing.
        </p>
      </main>
    </>
  );
}
