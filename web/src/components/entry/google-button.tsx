import { Google_Sans } from "next/font/google";
import Image from "next/image";
import Link from "next/link";

import "./entry.css";

// Google's button font. Next has no fallback metrics for it, so none are asked.
const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["latin"],
  weight: "500",
  adjustFontFallback: false,
});

// "Continue with Google" by Google's branding rules (read 13 Dec 2026): the
// light theme, Google Sans Medium 14/20, and the "G" cut unchanged from
// Google's own button assets. Real sign-in waits for accounts (T-131).
export function GoogleButton({ href }: { href: string }) {
  return (
    <Link className={`gbtn ${googleSans.variable}`} href={href}>
      <Image src="/google-g.png" alt="" width={20} height={20} unoptimized />
      Continue with Google
    </Link>
  );
}
