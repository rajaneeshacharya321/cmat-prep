import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  Caveat,
  Source_Serif_4,
  Space_Mono,
} from "next/font/google";
import { AccountSync } from "@/components/entry/account-sync";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
});

const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
});

// The reading face of the question paper (D-049).
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CMAT preparation for Nepal",
  description:
    "We are building free practice and mock tests for the Tribhuvan University CMAT. Nothing here is ready to use yet.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${caveat.variable} ${spaceMono.variable} ${sourceSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AccountSync />
        {children}
      </body>
    </html>
  );
}
