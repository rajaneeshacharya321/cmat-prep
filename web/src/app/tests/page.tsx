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
        <p>
          <Link href="/history">Your past attempts</Link>
        </p>
        <TestList />
      </main>
    </>
  );
}
