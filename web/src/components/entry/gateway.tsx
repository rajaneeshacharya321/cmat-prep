"use client";

import Link from "next/link";

import { DeskWelcome } from "@/components/home/desk-welcome";
import { samplePaper } from "@/lib/sample-test";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

import { GoogleButton } from "./google-button";
import "./gateway.css";

// The one door of the home page (D-045). A wide screen pins it as a tall ticket
// beside the sheet, a narrower one shows a slim strip above it. The top half is
// for an account (a returning visitor's way back to the desk comes first), the
// torn-off stub is for just trying. Until accounts exist (T-131) every sign-in
// link opens /sign-in, which says so.
export function Gateway() {
  const signedIn = useSignedIn();
  return (
    <div className="gate">
      <aside className="gate-card" aria-label="Ways in">
        <div className="gate-main">
          <DeskWelcome />
          {signedIn ? (
            <>
              <p className="gate-title">Welcome back</p>
              <p className="gate-sub">
                You are signed in. Your sheets are kept with your account.
              </p>
              <Link className="gate-email" href="/dashboard">
                Open your desk
              </Link>
            </>
          ) : (
            <>
              <p className="gate-title">Ready to practise?</p>
              <p className="gate-sub">
                Sign in to keep your sheets, streak and exam countdown.
              </p>
              <GoogleButton href="/sign-in" />
              <Link className="gate-email" href="/sign-in">
                or use email
              </Link>
            </>
          )}
        </div>
        <div className="gate-stub">
          <p className="gate-hand">Just want to try?</p>
          <Link className="gate-go" href="/sample" prefetch={false}>
            Sit the sample test<span aria-hidden="true">&nbsp;→</span>
          </Link>
          <p className="gate-fine">
            {samplePaper.length} questions, no account needed
          </p>
        </div>
        <Link
          className="gate-quick"
          href={signedIn ? "/dashboard" : "/sign-in"}
        >
          {signedIn ? "Your desk" : "Sign in"}
        </Link>
      </aside>
    </div>
  );
}
