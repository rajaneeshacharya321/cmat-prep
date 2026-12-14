import type { Metadata } from "next";
import { SampleTest } from "@/components/test/sample-test";

export const metadata: Metadata = {
  title: "Sample test",
  robots: { index: false },
};

export default function Page() {
  return <SampleTest />;
}
