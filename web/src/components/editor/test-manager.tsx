"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  fetchEditorTest,
  fetchEditorTests,
  saveEditorTest,
  setTestPublished,
  type Answer,
  type EditorTest,
} from "@/lib/editor-tests-client";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  not_editor: "This page is for editors only.",
  not_json: "That text is not a test in JSON form.",
  bad_input: "The test was refused. Check its fields, options and answers.",
  test_has_attempts:
    "Students have started this test. Save it under a new slug.",
  test_expired: "A question in this test has expired, so it cannot go live.",
  too_large: "The test is over 1 MB.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  network: "No connection. Check it, then retry.",
};
const problem = (code: string) =>
  PROBLEMS[code] ?? "Something went wrong on our side. Try again.";

// List, publish, withdraw and replace tests (t221).
export function TestManager({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();
  const [tests, setTests] = useState<EditorTest[] | null>(null);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(
    () =>
      fetchEditorTests().then((answer) => {
        if (answer.ok) setTests(answer.value);
        else setMessage(problem(answer.error));
      }),
    [],
  );

  useEffect(() => {
    if (signedIn) void reload();
  }, [signedIn, reload]);

  if (!accounts) {
    return (
      <p className="mt-6 text-muted-foreground">Accounts are not open yet.</p>
    );
  }
  if (!signedIn) {
    return (
      <p className="mt-6 text-muted-foreground">
        <Link className="underline underline-offset-4" href="/sign-in">
          Sign in
        </Link>{" "}
        with an editor account.
      </p>
    );
  }

  async function act(job: () => Promise<Answer<unknown>>, done: string) {
    setBusy(true);
    setMessage("");
    const answer = await job();
    setMessage(answer.ok ? done : problem(answer.error));
    if (answer.ok) await reload();
    setBusy(false);
  }

  async function edit(slug: string) {
    setBusy(true);
    const answer = await fetchEditorTest(slug);
    if (answer.ok) setDraft(JSON.stringify(answer.value, null, 2));
    setMessage(
      answer.ok
        ? "Loaded below. Saving it withdraws the test until you publish again."
        : problem(answer.error),
    );
    setBusy(false);
  }

  return (
    <div className="mt-6 space-y-8">
      <p role="status">{message}</p>
      {tests === null ? null : tests.length === 0 ? (
        <p>No tests yet.</p>
      ) : (
        <ul className="space-y-4">
          {tests.map((test) => (
            <li key={test.slug} className="rounded-xl border p-4">
              <h2 className="font-semibold">{test.title}</h2>
              <p className="text-sm text-muted-foreground">
                {test.slug}. {test.published ? "Published" : "Not published"}.
                Questions: {test.questions}. Minutes: {test.durationMinutes}.
                Attempts: {test.attempts}.
                {test.validUntil ? ` Expires ${test.validUntil}.` : ""}
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    act(
                      () => setTestPublished(test.slug, !test.published),
                      test.published ? "Withdrawn." : "Published.",
                    )
                  }
                >
                  {test.published ? "Withdraw" : "Publish"}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => edit(test.slug)}
                >
                  Open
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3">
        <label className="block font-medium" htmlFor="test-json">
          New or changed test (JSON)
        </label>
        <textarea
          id="test-json"
          className="h-64 w-full rounded border bg-background p-3 font-mono text-sm"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button
          disabled={busy || draft.trim() === ""}
          onClick={() =>
            act(() => saveEditorTest(draft), "Saved, not yet published.")
          }
        >
          Save test
        </Button>
      </div>
    </div>
  );
}
