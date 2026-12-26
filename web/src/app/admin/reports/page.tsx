import type { Metadata } from "next";

import { ReportQueue } from "@/components/editor/report-queue";
import { EditorNav } from "@/components/editor/editor-nav";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: `Question reports | ${brand.name}`,
  robots: { index: false },
};

// Unlinked. The page holds no data: every report comes from the editor API,
// which the database refuses to anyone who is not in the editors table.
export default function ReportsPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <EditorNav current="/admin/reports" />
        <h1 className="text-3xl font-semibold tracking-tight">
          Question reports
        </h1>
        <ReportQueue accounts={authConfig() !== null} />
      </main>
    </>
  );
}
