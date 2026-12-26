import Link from "next/link";
import dynamic from "next/dynamic";
import { SiteChrome } from "@/components/look/site-chrome";
import { type Guide, type GuideExample, isPublished } from "@/lib/guides";
import "./guide-print.css";

const MathText = dynamic(() =>
  import("@/components/content/math-text").then((module) => module.MathText),
);

function Examples({ examples }: { examples: GuideExample[] }) {
  return (
    <ul className="mt-4 space-y-3">
      {examples.map((example) => (
        <li key={example.question} className="rounded-xl border p-4">
          <p className="font-medium">
            <MathText text={example.question} />
          </p>
          <details className="mt-2 text-sm print:hidden">
            <summary className="cursor-pointer rounded-sm py-1 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">
              Show working for: {example.question}
            </summary>
            <p className="mt-2 text-muted-foreground">
              <MathText text={example.method} />
            </p>
            <p className="mt-1 font-semibold">
              Answer: <MathText text={example.answer} />
            </p>
          </details>
        </li>
      ))}
    </ul>
  );
}

export function GuidePage({ guide }: { guide: Guide }) {
  const examples = guide.sections.flatMap((section) => section.examples ?? []);

  return (
    <>
      <SiteChrome current="guide" />
      <main className="guide-doc mx-auto w-full max-w-3xl px-6 py-16">
        <Link
          className="text-sm underline underline-offset-4 print:hidden"
          href="/guides"
        >
          All study guides
        </Link>
        <h1 className="mt-8 text-4xl font-semibold tracking-tight">
          {guide.title}
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">{guide.summary}</p>
        <p className="mt-4 text-sm text-muted-foreground">
          {isPublished(guide)
            ? `Checked by ${guide.reviewedBy} on ${guide.reviewedOn}.`
            : "Draft: nobody has checked this guide yet."}
        </p>
        {guide.sections.map((section) => (
          <section key={section.heading} className="mt-10">
            <h2 className="text-xl font-semibold">{section.heading}</h2>
            {section.text ? <p className="mt-3">{section.text}</p> : null}
            {section.points ? (
              <ul className="mt-3 list-disc space-y-2 pl-5">
                {section.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : null}
            {section.examples ? <Examples examples={section.examples} /> : null}
          </section>
        ))}
        {/* On paper nothing can be tapped, so the working goes at the end. */}
        {examples.length ? (
          <section className="mt-12 hidden border-t pt-6 print:block">
            <h2 className="text-xl font-semibold">Answers</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
              {examples.map((example) => (
                <li key={example.question}>
                  {example.method} <strong>Answer: {example.answer}</strong>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        <p className="mt-12 border-t pt-6 print:hidden">
          <Link
            className="underline underline-offset-4"
            href="/sample"
            prefetch={false}
          >
            Try the sample test
          </Link>
        </p>
      </main>
    </>
  );
}
