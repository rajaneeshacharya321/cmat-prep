import type { Metadata } from "next";
import { Suspense } from "react";

import { ExamRunner } from "@/components/exam/exam-runner";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Your test | ${brand.name}`,
  robots: { index: false },
};

// The attempt is read in the browser, so only the shell is built ahead.
export default function AttemptPage() {
  return (
    <>
      <link rel="preload" href="/attempt-prefetch.js" as="script" />
      <script async src="/attempt-prefetch.js" />
      <SiteChrome current="tests" />
      <main className="xm">
        <Suspense fallback={<p role="status">Loading your test…</p>}>
          <ExamRunner />
        </Suspense>
      </main>
    </>
  );
}
