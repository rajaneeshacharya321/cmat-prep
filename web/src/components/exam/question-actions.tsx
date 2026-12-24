"use client";

import { useState } from "react";
import { toggleBookmark } from "@/lib/bookmark-client";
import { sendReport } from "@/lib/report-client";
import type { ReportKind } from "@/lib/reports-api";

// A Record, so a new kind on the server is a type error here.
const KINDS: Record<ReportKind, string> = {
  wrong_answer: "The answer is wrong",
  typo: "Spelling or typing mistake",
  unclear: "The question is unclear",
  other: "Something else",
};

const SAVE_FAILED: Record<string, string> = {
  not_signed_in: "Sign in again to save questions.",
  limit_reached: "Your saved list is full. Remove one first.",
};
const REPORT_FAILED: Record<string, string> = {
  not_signed_in: "Sign in again to send a report.",
  rate_limited: "Too many reports. Try again later.",
};

// Save and report, under one question of a finished attempt (T-034, T-072).
export function QuestionActions({
  questionId,
  attemptId,
  number,
  saved,
  onSaved,
}: {
  questionId: string;
  attemptId: string;
  number: number;
  saved: boolean;
  onSaved: (questionId: string, on: boolean) => void;
}) {
  const [kind, setKind] = useState<ReportKind>("wrong_answer");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setBusy(true);
    setMessage("");
    const result = await toggleBookmark(questionId, !saved);
    if (result.ok) onSaved(questionId, result.value.bookmarked);
    else setMessage(SAVE_FAILED[result.error] ?? "Not saved. Try again.");
    setBusy(false);
  }

  async function report() {
    setBusy(true);
    setMessage("");
    const result = await sendReport({ questionId, attemptId, kind, note });
    if (result.ok) {
      setNote("");
      setMessage("Report sent. Thank you.");
    } else {
      setMessage(REPORT_FAILED[result.error] ?? "Not sent. Try again.");
    }
    setBusy(false);
  }

  return (
    <>
      <div className="xm-row">
        <button type="button" disabled={busy} onClick={save}>
          {saved ? "Remove from saved" : "Save question"}
          <span className="sr-only"> {number}</span>
        </button>
      </div>
      <details>
        <summary>
          Report a problem
          <span className="sr-only"> with question {number}</span>
        </summary>
        <div className="xm-row">
          <label>
            What is wrong{" "}
            <select
              className="xm-number"
              value={kind}
              onChange={(e) => setKind(e.target.value as ReportKind)}
            >
              {Object.entries(KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Note (optional){" "}
            <input
              className="xm-number"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button type="button" disabled={busy} onClick={report}>
            Send report
          </button>
        </div>
      </details>
      <p role="status">{message}</p>
    </>
  );
}
