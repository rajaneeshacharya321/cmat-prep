"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  deleteTest,
  fetchEditorTest,
  fetchEditorTests,
  saveEditorTest,
  setTestPractice,
  setTestPublished,
  type Answer,
  type EditorTest,
} from "@/lib/editor-tests-client";
import { findReportedQuestion, type ReportTarget } from "@/lib/report-target";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  not_editor: "This page is for editors only.",
  editor_mfa_required:
    "Verify an authenticator in Account security before using editor tools.",
  not_json: "That text is not a test in JSON form.",
  bad_input: "The test was refused. Check its fields, options and answers.",
  test_has_attempts:
    "Students have started this test. Save it under a new slug.",
  test_expired: "A question in this test has expired, so it cannot go live.",
  test_published: "Withdraw the test before deleting it.",
  test_not_published: "Publish the test before opening it for practice.",
  too_large: "The test is over 1 MB.",
  not_set_up: "The database has not been updated for this page yet.",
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
  const [reportedQuestion, setReportedQuestion] = useState<ReportTarget | null>(
    null,
  );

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

  // A report link loads the editor test and shows only the question text/options
  // beside the JSON. Answer keys stay in the editor payload, not this preview.
  useEffect(() => {
    if (!signedIn) return;
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("test");
    const questionId = params.get("question");
    if (!slug || !questionId) return;
    let live = true;
    void fetchEditorTest(slug).then((answer) => {
      if (!live) return;
      if (!answer.ok) {
        setMessage(problem(answer.error));
        setBusy(false);
        return;
      }
      const target = findReportedQuestion(answer.value, questionId);
      setDraft(JSON.stringify(answer.value, null, 2));
      setReportedQuestion(target);
      setMessage(
        target
          ? `Loaded ${slug}; this report points to question ${questionId}.`
          : `Loaded ${slug}, but question ${questionId} was not found.`,
      );
      setBusy(false);
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

  useEffect(() => {
    if (!reportedQuestion) return;
    document
      .getElementById("reported-question")
      ?.scrollIntoView({ block: "center" });
  }, [reportedQuestion]);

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
          href="/sign-in?next=%2Fadmin%2Ftests"
        >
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
    setReportedQuestion(null);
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
                {test.inPractice ? " Open for practice." : ""}
                Questions: {test.questions}. Minutes: {test.durationMinutes}.
                Attempts: {test.attempts}.
                {test.validUntil ? ` Expires ${test.validUntil}.` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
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
                {test.published && test.inPractice !== undefined ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      // Practice shows answers, so a mock test should not be opened.
                      const open = !test.inPractice;
                      if (
                        !open ||
                        window.confirm(
                          `Open ${test.slug} for practice? Students will see its answers.`,
                        )
                      ) {
                        void act(
                          () => setTestPractice(test.slug, open),
                          open ? "Open for practice." : "Closed for practice.",
                        );
                      }
                    }}
                  >
                    {test.inPractice ? "Close practice" : "Open for practice"}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => edit(test.slug)}
                >
                  Open
                </Button>
                {!test.published && test.attempts === 0 ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Delete ${test.slug} for good?`)) {
                        void act(() => deleteTest(test.slug), "Deleted.");
                      }
                    }}
                  >
                    Delete
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {reportedQuestion && (
        <section
          id="reported-question"
          data-question-id={reportedQuestion.questionId}
          className="rounded-xl border p-4"
          aria-labelledby="reported-question-title"
        >
          <p className="text-sm text-muted-foreground">
            Report target · {reportedQuestion.section || "Unsectioned"}
          </p>
          <h2 id="reported-question-title" className="mt-1 font-semibold">
            Question {reportedQuestion.questionId}
          </h2>
          <p className="mt-2 whitespace-pre-wrap">{reportedQuestion.stem}</p>
          {reportedQuestion.options.length > 0 && (
            <ol className="mt-2 list-inside list-[upper-alpha] space-y-1">
              {reportedQuestion.options.map((option, index) => (
                <li key={index}>{option}</li>
              ))}
            </ol>
          )}
        </section>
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
