import type { Metadata } from "next";

import { QuestionStats } from "@/components/editor/question-stats";
import { EditorNav } from "@/components/editor/editor-nav";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: `Question results | ${brand.name}`,
  robots: { index: false },
};

// Unlinked, like the other editor pages: the database refuses anyone who is not
// in the editors table.
export default function QuestionStatsPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <EditorNav current="/admin/stats" />
        <h1 className="text-3xl font-semibold tracking-tight">
          Question results
        </h1>
        <QuestionStats accounts={authConfig() !== null} />
      </main>
    </>
  );
}
