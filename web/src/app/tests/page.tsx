import type { Metadata } from "next";
import Link from "next/link";

import { TestList } from "@/components/exam/test-list";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Tests | ${brand.name}`,
  robots: { index: false },
};

export default function TestsPage() {
  return (
    <>
      <SiteChrome current="tests" />
      <main className="xm">
        <h1>Tests</h1>
        <p className="xm-card">
          Your published tests appear below. Choose Start to begin, or Resume to
          continue an unfinished attempt. Your answers are saved as you go.
        </p>
        <p>
          <Link href="/history">Your past attempts</Link>
        </p>
        <TestList />
      </main>
    </>
  );
}
