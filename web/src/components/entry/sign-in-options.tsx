"use client";

import Link from "next/link";
import { useState, type FormEvent, type MouseEvent } from "react";

import { createBrowserAuthClient } from "@/lib/supabase/browser";
import { authConfig } from "@/lib/supabase/config";

import { GoogleButton } from "./google-button";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "error"; text: string };

// The real way in, shown only when Supabase is set up (T-131). The links keep
// their guest address, so the desk still opens if a script fails to run.
export function SignInOptions() {
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  function client() {
    const config = authConfig();
    return config ? createBrowserAuthClient(config) : null;
  }

  function redirectTo() {
    return `${window.location.origin}/auth/callback?next=/dashboard`;
  }

  async function google(event: MouseEvent<HTMLAnchorElement>) {
    const supabase = client();
    if (!supabase) return;
    event.preventDefault();
    setStatus({ kind: "sending" });
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (error)
      setStatus({
        kind: "error",
        text: "Google sign-in did not start. Try again.",
      });
  }

  async function emailLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = client();
    if (!supabase || !email.trim()) return;
    setStatus({ kind: "sending" });
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo() },
    });
    setStatus(
      error
        ? {
            kind: "error",
            text: "The email link was not sent. Check the address and try again.",
          }
        : { kind: "sent" },
    );
  }

  return (
    <>
      <GoogleButton href="/dashboard" onClick={google} />
      {showEmail ? (
        <form className="entry-form" onSubmit={emailLink}>
          <label htmlFor="entry-email-input">Email address</label>
          <input
            id="entry-email-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" disabled={status.kind === "sending"}>
            Send me a sign-in link
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="entry-email"
          onClick={() => setShowEmail(true)}
        >
          Continue with email
        </button>
      )}
      <p className="entry-status" role="status">
        {status.kind === "sent" && "Check your email for the sign-in link."}
        {status.kind === "error" && status.text}
      </p>
      <p className="entry-back">
        <Link href="/dashboard">Continue as a guest</Link>
      </p>
    </>
  );
}
