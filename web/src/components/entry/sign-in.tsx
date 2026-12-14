import Link from "next/link";

import { SiteChrome } from "@/components/look/site-chrome";

import { GoogleButton } from "./google-button";

// The way in before accounts exist (T-138): both buttons open the guest desk,
// and the page says so first. T-131 wires them to real sign-in.
export function SignIn() {
  return (
    <>
      <SiteChrome current="sign-in" />
      <main className="entry">
        <section className="entry-card" aria-labelledby="entry-title">
          <h1 id="entry-title">Sign in</h1>
          <p>
            Accounts are not open yet. For now both buttons open your guest
            desk, and your sheets stay in this browser only.
          </p>
          <GoogleButton href="/dashboard" />
          <Link className="entry-email" href="/dashboard">
            Continue with email
          </Link>
          <p className="entry-back">
            <Link href="/">Back to the practice sheet</Link>
          </p>
        </section>
      </main>
    </>
  );
}
