import type { Metadata } from "next";

import { SiteChrome } from "@/components/look/site-chrome";
import { NoticeList } from "@/components/notices/notice-list";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

// noindex until there are real notices to find.
export const metadata: Metadata = {
  title: `Notices | ${brand.name}`,
  robots: { index: false },
};

export default function NoticesPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Notices</h1>
        <NoticeList accounts={authConfig() !== null} />
      </main>
    </>
  );
}
