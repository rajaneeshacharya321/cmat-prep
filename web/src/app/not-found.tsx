import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/look/logo";
import { brand } from "@/lib/brand";
import "@/components/entry/entry.css";

export const metadata: Metadata = {
  title: `Page not found | ${brand.name}`,
};

export default function NotFound() {
  return (
    <main className="entry">
      <header>
        <Logo />
      </header>
      <section className="entry-card" aria-labelledby="missing-title">
        <h1 id="missing-title">Page not found</h1>
        <p>There is no page at this address. It may have moved.</p>
        <Link className="entry-email" href="/sample" prefetch={false}>
          Try the sample test
        </Link>
        <p className="entry-back">
          <Link href="/">Go to the home page</Link>
        </p>
      </section>
    </main>
  );
}
