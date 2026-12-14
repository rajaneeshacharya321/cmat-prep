import type { Metadata } from "next";
import { SampleTest } from "@/components/test/sample-test";

export const metadata: Metadata = {
  title: "Sample test",
  robots: { index: false },
};

// The unfinished attempt saved in this browser (T-135).
export default function Page() {
  return <SampleTest resume />;
}
