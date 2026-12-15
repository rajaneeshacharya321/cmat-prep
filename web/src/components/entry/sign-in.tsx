import Link from "next/link";
import { Suspense } from "react";

import { SiteChrome } from "@/components/look/site-chrome";
import { authConfig } from "@/lib/supabase/config";

import { GoogleButton } from "./google-button";
import { SignInNotice } from "./sign-in-notice";
import { SignInOptions } from "./sign-in-options";

// With Supabase set up (T-131) the buttons sign in for real. Without it the
// page is the way in before accounts exist (T-138): both buttons open the guest
// desk, and the page says so first.
export function SignIn() {
  const accounts = authConfig() !== null;
  return (
    <>
      <SiteChrome current="sign-in" />
      <main className="entry">
        <section className="entry-card" aria-labelledby="entry-title">
          <h1 id="entry-title">Sign in</h1>
          <Suspense fallback={null}>
            <SignInNotice />
          </Suspense>
          {accounts ? (
            <>
              <p>
                Sign in with Google or an email link. Your sheets still stay in
                this browser for now.
              </p>
              <SignInOptions />
            </>
          ) : (
            <>
              <p>
                Accounts are not open yet. For now both buttons open your guest
                desk, and your sheets stay in this browser only.
              </p>
              <GoogleButton href="/dashboard" />
              <Link className="entry-email" href="/dashboard">
                Continue with email
              </Link>
            </>
          )}
          <p className="entry-back">
            <Link href="/">Back to the practice sheet</Link>
          </p>
        </section>
      </main>
    </>
  );
}
