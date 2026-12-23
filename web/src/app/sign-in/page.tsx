import type { Metadata } from "next";
import { SignIn } from "@/components/entry/sign-in";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Sign in | ${brand.name}`,
  robots: { index: false },
};

export default function Page() {
  return <SignIn />;
}
