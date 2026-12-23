"use client";

import Link from "next/link";

import { Logo } from "@/components/look/logo";
import "@/components/entry/entry.css";

// The error itself is not shown: it can hold details a student should not see.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="entry">
      <header>
        <Logo />
      </header>
      <section className="entry-card" aria-labelledby="broken-title">
        <h1 id="broken-title">Something went wrong</h1>
        <p role="alert">This page could not be shown. Please try again.</p>
        <button type="button" className="entry-email" onClick={() => retry()}>
          Try again
        </button>
        <p className="entry-back">
          <Link href="/">Go to the home page</Link>
        </p>
      </section>
    </main>
  );
}
