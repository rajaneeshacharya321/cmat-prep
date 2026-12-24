import type { Metadata } from "next";

import { StudyPlanView } from "@/components/study-plan/study-plan-view";
import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Study plan | ${brand.name}`,
  robots: { index: false },
};

export default function StudyPlanPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <StudyPlanView />
    </>
  );
}
