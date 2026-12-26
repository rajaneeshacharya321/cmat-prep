import type { Metadata } from "next";
import { Suspense } from "react";
import { Bricolage_Grotesque, Caveat, Space_Mono } from "next/font/google";
import { AccessibilityPreferencesGate } from "@/components/accessibility/accessibility-preferences-gate";
import { AccountSyncGate } from "@/components/entry/account-sync-gate";
import { ServiceWorker } from "@/components/entry/service-worker";
import { brand } from "@/lib/brand";
import { createPageMetadata, siteUrl } from "@/lib/seo";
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

// No path here: every page inherits this, and only the home page is "/".
export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: siteUrl } : {}),
  ...createPageMetadata({
    title: `${brand.name} | CMAT preparation for Nepal`,
    description:
      "A developing CMAT preparation resource for students in Nepal, with practice and mock-test tools taking shape.",
  }),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${caveat.variable} ${spaceMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AccountSyncGate />
        <ServiceWorker />
        <Suspense fallback={null}>
          <AccessibilityPreferencesGate />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
