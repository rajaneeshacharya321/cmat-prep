"use client";

import Link from "next/link";

import { Logo } from "@/components/look/logo";
import "./globals.css";
import "@/components/entry/entry.css";

// Shown when the root layout itself fails: error.tsx cannot catch that. It
// draws its own document, and like error.tsx never shows the error.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <main className="entry">
          <header>
            <Logo />
          </header>
          <section className="entry-card" aria-labelledby="broken-title">
            <h1 id="broken-title">Something went wrong</h1>
            <p role="alert">This page could not be shown. Please try again.</p>
            <button
              type="button"
              className="entry-email"
              onClick={() => retry()}
            >
              Try again
            </button>
            <p className="entry-back">
              <Link href="/">Go to the home page</Link>
            </p>
          </section>
        </main>
      </body>
    </html>
  );
}
