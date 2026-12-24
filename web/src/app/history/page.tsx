import type { Metadata } from "next";
import Link from "next/link";

import { HistoryView } from "@/components/history/history-view";
import { MyReports } from "@/components/history/my-reports";
import { SectionProgress } from "@/components/history/section-progress";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Your history | ${brand.name}`,
  robots: { index: false },
};

export default function HistoryPage() {
  return (
    <>
      <SiteChrome current="tests" />
      <main className="xm">
        <h1>Your history</h1>
        <p>
          <Link href="/mistakes">Questions you missed</Link>
        </p>
        <SectionProgress />
        <HistoryView />
        <MyReports />
      </main>
    </>
  );
}
