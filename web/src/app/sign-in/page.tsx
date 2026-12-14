import type { Metadata } from "next";
import { SignIn } from "@/components/entry/sign-in";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

export default function Page() {
  return <SignIn />;
}
