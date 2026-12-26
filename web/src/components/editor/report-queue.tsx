"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  fetchReports,
  markReport,
  REPORT_STATUSES,
  type HandledStatus,
  type ReportQueue as Queue,
  type ReportStatus,
} from "@/lib/editor-client";
import { reportTargetHref } from "@/lib/report-target";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  not_editor: "This page is for editors only.",
  editor_mfa_required:
    "Verify an authenticator in Account security before using editor tools.",
  not_set_up: "The database has not been updated for this page yet.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  network: "No connection. Check it, then retry.",
};
const problem = (code: string) =>
  PROBLEMS[code] ?? "Something went wrong on our side. Try again.";

const MARKS: HandledStatus[] = ["seen", "fixed", "rejected"];

// The question reports students send, newest first (t207).
export function ReportQueue({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();
  const [status, setStatus] = useState<ReportStatus>("open");
  const [queue, setQueue] = useState<Queue | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    fetchReports(status).then((answer) => {
      if (!current) return;
      setQueue(answer.ok ? answer.value : null);
      setMessage(answer.ok ? "" : problem(answer.error));
    });
    return () => {
      current = false;
    };
  }, [signedIn, status, round]);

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
          href="/sign-in?next=%2Fadmin%2Freports"
        >
          Sign in
        </Link>{" "}
        with an editor account.
      </p>
    );
  }

  const mark = async (id: string, next: HandledStatus) => {
    setBusy(id);
    const answer = await markReport(id, next);
    if (answer.ok) setRound((n) => n + 1);
    else setMessage(problem(answer.error));
    setBusy("");
  };

  return (
    <>
      <label className="mt-6 block text-sm">
        Show
        <select
          className="mt-1 block rounded-md border bg-background px-3 py-2"
          value={status}
          onChange={(event) => {
            setQueue(null);
            setMessage("");
            setStatus(event.target.value as ReportStatus);
          }}
        >
          {REPORT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-4" role="status">
        {message || (queue === null ? "Loading…" : "")}
      </p>
      {queue && queue.items.length === 0 && (
        <p className="text-muted-foreground">No {status} reports.</p>
      )}
      <ul className="space-y-4">
        {queue?.items.map((report) => (
          <li key={report.id} className="rounded-md border p-4">
            <p className="font-semibold">
              {report.questionId} · {report.kind.replaceAll("_", " ")}
            </p>
            <p className="text-sm text-muted-foreground">
              {report.test ?? "no test"} · {report.createdAt.slice(0, 10)}
            </p>
            {report.test ? (
              <p className="mt-2 text-sm">
                <Link
                  className="underline underline-offset-4"
                  href={reportTargetHref(report.test, report.questionId)}
                >
                  Open question in test editor
                </Link>
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                The original attempt was removed, so its test link is
                unavailable.
              </p>
            )}
            {report.note && (
              <p className="mt-2 break-words whitespace-pre-wrap">
                {report.note}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {MARKS.filter((next) => next !== status).map((next) => (
                <Button
                  key={next}
                  variant="outline"
                  disabled={busy !== ""}
                  onClick={() => mark(report.id, next)}
                  aria-label={`Mark ${report.questionId} ${next}`}
                >
                  Mark {next}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {queue?.more && (
        <p className="mt-4 text-sm text-muted-foreground">
          Only the newest are shown. Handle some to see older ones.
        </p>
      )}
    </>
  );
}
