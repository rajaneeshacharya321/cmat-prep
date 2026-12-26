import type { Metadata } from "next";

import { TestManager } from "@/components/editor/test-manager";
import { EditorNav } from "@/components/editor/editor-nav";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: `Manage tests | ${brand.name}`,
  robots: { index: false },
};

// Unlinked. The page holds no data: the editor API gets it, and the database
// refuses anyone who is not in the editors table.
export default function ManageTestsPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <EditorNav current="/admin/tests" />
        <h1 className="text-3xl font-semibold tracking-tight">Manage tests</h1>
        <TestManager accounts={authConfig() !== null} />
      </main>
    </>
  );
}
