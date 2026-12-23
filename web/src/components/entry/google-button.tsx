import { Google_Sans } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import type { MouseEvent } from "react";

import "./entry.css";

// Google's button font. Next has no fallback metrics for it, so none are asked.
// Not preloaded: it is used by one button, and every page was fetching it (T-171).
const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["latin"],
  weight: "500",
  adjustFontFallback: false,
  preload: false,
});

// "Continue with Google" by Google's branding rules (read 13 Dec 2026): the
// light theme, Google Sans Medium 14/20, and the "G" cut unchanged from
// Google's own button assets. With onClick the click starts real sign-in (T-131); the href stays as the guest fallback.
export function GoogleButton({
  href,
  onClick,
}: {
  href: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <Link
      className={`gbtn ${googleSans.variable}`}
      href={href}
      onClick={onClick}
    >
      <Image src="/google-g.png" alt="" width={20} height={20} unoptimized />
      Continue with Google
    </Link>
  );
}
