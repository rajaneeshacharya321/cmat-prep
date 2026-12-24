"use client";

import Link from "next/link";
import { useState, type FormEvent, type MouseEvent } from "react";

import { signInWithCode, type CodeResult } from "@/lib/email-code";
import { authConfig } from "@/lib/supabase/config";
import { loadBrowserAuthClient } from "@/lib/supabase/session";

import { GoogleButton } from "./google-button";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "error"; text: string };

const CODE_PROBLEMS: Record<Exclude<CodeResult, "ok">, string> = {
  bad_code: "That code did not work. Check it, or send a new email.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  failed: "The code could not be checked. Check your connection and retry.",
};

// The real way in, shown only when Supabase is set up (T-131). The links keep
// their guest address, so the desk still opens if a script fails to run.
export function SignInOptions() {
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const [code, setCode] = useState("");
  const [codeProblem, setCodeProblem] = useState("");
  const [checking, setChecking] = useState(false);

  async function useCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const config = authConfig();
    if (!config) return;
    setChecking(true);
    setCodeProblem("");
    let result: CodeResult = "failed";
    try {
      const supabase = await loadBrowserAuthClient(config);
      result = await signInWithCode(supabase, email, code);
    } catch {
      // The sign-in library did not load: same as a failed check.
    }
    // A full load, so every part of the desk sees the new session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (result === "ok") return window.location.assign("/dashboard");
    setCodeProblem(CODE_PROBLEMS[result]);
    setChecking(false);
  }

  function redirectTo() {
    return `${window.location.origin}/auth/callback?next=/dashboard`;
  }

  async function google(event: MouseEvent<HTMLAnchorElement>) {
    const config = authConfig();
    if (!config) return;
    // Before any await, or the link would already have been followed.
    event.preventDefault();
    setStatus({ kind: "sending" });
    try {
      const supabase = await loadBrowserAuthClient(config);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectTo() },
      });
      if (error) throw error;
    } catch {
      setStatus({
        kind: "error",
        text: "Google sign-in did not start. Try again.",
      });
    }
  }

  async function emailLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const config = authConfig();
    if (!config || !email.trim()) return;
    setStatus({ kind: "sending" });
    try {
      const supabase = await loadBrowserAuthClient(config);
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo() },
      });
      if (error) throw error;
      setStatus({ kind: "sent" });
    } catch {
      setStatus({
        kind: "error",
        text: "The email link was not sent. Check the address and try again.",
      });
    }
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
            onChange={(event) => {
              setEmail(event.target.value);
              setStatus({ kind: "idle" });
            }}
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
      {status.kind === "sent" && (
        <form className="entry-form" onSubmit={useCode}>
          <label htmlFor="entry-code-input">
            Link opens in another browser? Type the code from the email
          </label>
          <input
            id="entry-code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <button type="submit" disabled={checking}>
            Sign in with the code
          </button>
          <p className="entry-status" role="alert">
            {codeProblem}
          </p>
        </form>
      )}
      <p className="entry-back">
        <Link href="/dashboard">Continue as a guest</Link>
      </p>
      <p className="entry-back">
        <Link href="/account">Download or delete your data</Link>
      </p>
    </>
  );
}
