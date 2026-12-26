import type { Metadata } from "next";

import { StudyProfileForm } from "@/components/account/study-profile";
import { StudyHistory } from "@/components/account/study-history";
import { SecuritySettings } from "@/components/account/security-settings";
import { YourData } from "@/components/account/your-data";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { authConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: `Your data | ${brand.name}`,
  robots: { index: false },
};

export default function AccountPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-semibold tracking-tight">Your data</h1>
        <SecuritySettings enabled={authConfig() !== null} />
        <StudyHistory accounts={authConfig() !== null} />
        <StudyProfileForm />
        <YourData accounts={authConfig() !== null} />
      </main>
    </>
  );
}
