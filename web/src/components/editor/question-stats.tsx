"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { fetchStats, warning, type TestStats } from "@/lib/stats-client";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  not_editor: "This page is for editors only.",
  editor_mfa_required:
    "Verify an authenticator in Account security before using editor tools.",
  not_found: "No test has that slug.",
  not_set_up: "The database has not been updated for this page yet.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  network: "No connection. Check it, then retry.",
};
const problem = (code: string) =>
  PROBLEMS[code] ?? "Something went wrong on our side. Try again.";

const LETTERS = ["A", "B", "C", "D"];

export function QuestionStats({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();
  const [slug, setSlug] = useState("");
  const [stats, setStats] = useState<TestStats | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!accounts) {
    return (
      <p className="mt-6 text-muted-foreground">Accounts are not open yet.</p>
    );
  }
  if (!signedIn) {
    return (
      <p className="mt-6 text-muted-foreground">
        <Link
          className="underline underline-offset-4"
          href="/sign-in?next=%2Fadmin%2Fstats"
        >
          Sign in
        </Link>{" "}
        with an editor account.
      </p>
    );
  }

  async function show(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const answer = await fetchStats(slug.trim());
    setStats(answer.ok ? answer.value : null);
    setMessage(answer.ok ? "" : problem(answer.error));
    setBusy(false);
  }

  return (
    <>
      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={show}>
        <label className="block text-sm">
          Test slug
          <input
            className="mt-1 block rounded-md border bg-background px-3 py-2"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            required
          />
        </label>
        <Button type="submit" disabled={busy}>
          Show results
        </Button>
      </form>
      {message ? (
        <p role="alert" className="mt-4">
          {message}
        </p>
      ) : null}
      {stats ? (
        <>
          <h2 className="mt-8 text-xl font-semibold">{stats.title}</h2>
          <p role="status">Finished attempts: {stats.attempts}</p>
          <ol className="mt-4 space-y-4">
            {stats.questions.map((q) => {
              const flag = warning(q);
              return (
                <li key={q.position} className="rounded-md border p-4">
                  <p>
                    {q.position + 1}. {q.stem}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {q.section}: {q.right} right, {q.wrong} wrong, {q.blank} not
                    answered
                  </p>
                  {q.kind === "choice" ? (
                    <ul className="mt-2 text-sm">
                      {q.options.map((option, i) => (
                        <li key={i}>
                          {LETTERS[i]}. {option}: {q.picks[i] ?? 0}
                          {i === q.correct ? " (key)" : ""}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm">Key: {q.correctNumber}</p>
                  )}
                  {flag ? <p className="mt-2 font-medium">{flag}</p> : null}
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </>
  );
}
