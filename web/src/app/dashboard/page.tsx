import type { Metadata } from "next";
import { Desk } from "@/components/desk/desk";

export const metadata: Metadata = {
  title: "Your desk",
  robots: { index: false },
};

export default function Page() {
  return <Desk />;
}
