import type { Metadata } from "next";

import { NoticeManager } from "@/components/editor/notice-manager";
import { EditorNav } from "@/components/editor/editor-nav";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: `Notices editor | ${brand.name}`,
  robots: { index: false },
};

// Unlinked; the database refuses anyone who is not an editor.
export default function NoticesEditorPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <EditorNav current="/admin/notices" />
        <h1 className="text-3xl font-semibold tracking-tight">Edit notices</h1>
        <NoticeManager accounts={authConfig() !== null} />
      </main>
    </>
  );
}
