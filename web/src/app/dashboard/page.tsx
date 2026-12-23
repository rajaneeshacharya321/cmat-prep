import type { Metadata } from "next";
import { Desk } from "@/components/desk/desk";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Your desk | ${brand.name}`,
  robots: { index: false },
};

export default function Page() {
  return <Desk />;
}
