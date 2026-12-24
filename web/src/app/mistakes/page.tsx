import type { Metadata } from "next";
import Link from "next/link";

import { MistakeList } from "@/components/history/mistake-list";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Questions you missed | ${brand.name}`,
  robots: { index: false },
};

export default function MistakesPage() {
  return (
    <>
      <SiteChrome current="tests" />
      <main className="xm">
        <h1>Questions you missed</h1>
        <p>
          <Link href="/history">Your past attempts</Link>
        </p>
        <MistakeList />
      </main>
    </>
  );
}
