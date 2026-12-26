"use client";

import { useCallback, useEffect, useState } from "react";

import { useSignedIn } from "@/lib/supabase/use-signed-in";
import { fetchProgress, ProgressError } from "@/lib/progress-client";
import type { Progress } from "@/lib/progress-api";
import { formatClock } from "@/lib/sample-test";

function message(error: ProgressError): string {
  if (error.code === "accounts_off")
    return "Account progress is not available yet.";
  if (error.code === "not_signed_in")
    return "Your sign-in has ended. Sign in again to load account progress.";
  if (error.code === "rate_limited")
    return "Too many requests. Wait a moment, then try again.";
  if (error.code === "offline")
    return "Account progress could not load. Check your connection and try again.";
  return "Account progress could not be loaded. Try again later.";
}

function progressError(caught: unknown): ProgressError {
  return caught instanceof ProgressError
    ? caught
    : new ProgressError("server_error", 500);
}

function ProgressRows({ progress }: { progress: Progress }) {
  return (
    <ul className="mt-3 space-y-3">
      {progress.sections.map((section) => {
        const timing = progress.timing.sections.find(
          (item) => item.section === section.section,
        );
        return (
          <li key={section.section}>
            <h3 className="font-medium">{section.section}</h3>
            <p className="text-sm text-muted-foreground">
              {section.correct} right · {section.wrong} wrong · {section.blank}{" "}
              blank · {section.total} total
            </p>
            <p className="text-sm text-muted-foreground">
              {section.recentTotal > 0
                ? `${section.recentCorrect} of ${section.recentTotal} right in recent attempts`
                : "No recent questions in this section."}
            </p>
            <p className="text-sm text-muted-foreground">
              {timing &&
              timing.timedQuestions > 0 &&
              timing.averageSeconds !== null
                ? `${formatClock(timing.averageSeconds)} average per timed question`
                : "No question timing recorded for this section."}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function ServerProgressCard() {
  const signedIn = useSignedIn();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<ProgressError | null>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(() => fetchProgress(), []);

  const reload = useCallback(() => {
    setBusy(true);
    setError(null);
    void load()
      .then(setProgress)
      .catch((caught: unknown) => setError(progressError(caught)))
      .finally(() => setBusy(false));
  }, [load]);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void load()
      .then((value) => {
        if (live) setProgress(value);
      })
      .catch((caught: unknown) => {
        if (live) setError(progressError(caught));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [signedIn, load]);

  if (!signedIn) return null;

  return (
    <section
      className="desk-card"
      data-card="server-progress"
      aria-labelledby="desk-server-progress"
    >
      <h2 id="desk-server-progress">Your test progress</h2>
      {busy && progress === null ? (
        <p className="desk-sub" role="status">
          Loading your account progress…
        </p>
      ) : error ? (
        <div>
          <p className="desk-sub" role="status">
            {message(error)}
          </p>
          <button
            className="desk-btn mt-3"
            type="button"
            disabled={busy}
            onClick={() => void reload()}
          >
            {busy ? "Trying…" : "Try again"}
          </button>
        </div>
      ) : progress === null || progress.attempts === 0 ? (
        <p className="desk-sub">
          Complete a server test to see your section progress here.
        </p>
      ) : (
        <>
          <p className="desk-sub">
            {progress.attempts} completed{" "}
            {progress.attempts === 1 ? "test" : "tests"} on your account.
          </p>
          <p className="desk-sub">
            {progress.timing.timedQuestions > 0 &&
            progress.timing.averageSeconds !== null
              ? `${formatClock(progress.timing.averageSeconds)} average per question across ${progress.timing.timedQuestions} timed questions.`
              : "No question timing recorded yet. Older untracked attempts are not included."}
          </p>
          <ProgressRows progress={progress} />
          <button
            className="desk-btn mt-3"
            type="button"
            disabled={busy}
            onClick={() => void reload()}
          >
            {busy ? "Refreshing…" : "Refresh progress"}
          </button>
        </>
      )}
    </section>
  );
}
