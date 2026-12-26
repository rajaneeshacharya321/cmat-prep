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
  const [action, setAction] = useState<{
    kind: ReportKind;
    note: string;
    busy: boolean;
    message: string;
  }>({
    kind: "wrong_answer",
    note: "",
    busy: false,
    message: "",
  });
  const [reportOpen, setReportOpen] = useState(false);
  const { kind, note, busy, message } = action;

  async function save() {
    setAction((previous) => ({ ...previous, busy: true, message: "" }));
    const result = await toggleBookmark(questionId, !saved);
    if (result.ok) {
      onSaved(questionId, result.value.bookmarked);
      setAction((previous) => ({ ...previous, busy: false }));
    } else {
      setAction((previous) => ({
        ...previous,
        busy: false,
        message: SAVE_FAILED[result.error] ?? "Not saved. Try again.",
      }));
    }
  }

  async function report() {
    setAction((previous) => ({ ...previous, busy: true, message: "" }));
    const result = await sendReport({ questionId, attemptId, kind, note });
    if (result.ok) {
      setAction((previous) => ({
        ...previous,
        note: "",
        busy: false,
        message: "Report sent. Thank you.",
      }));
    } else {
      setAction((previous) => ({
        ...previous,
        busy: false,
        message: REPORT_FAILED[result.error] ?? "Not sent. Try again.",
      }));
    }
  }

  return (
    <>
      <div className="xm-row">
        <button type="button" disabled={busy} onClick={save}>
          {saved ? "Remove from saved" : "Save question"}
          <span className="sr-only"> {number}</span>
        </button>
      </div>
      <details onToggle={(event) => setReportOpen(event.currentTarget.open)}>
        <summary>
          Report a problem
          <span className="sr-only"> with question {number}</span>
        </summary>
        {reportOpen ? (
          <div className="xm-row">
            <label>
              What is wrong{" "}
              <select
                className="xm-number"
                value={kind}
                onChange={(e) =>
                  setAction((previous) => ({
                    ...previous,
                    kind: e.target.value as ReportKind,
                  }))
                }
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
                onChange={(e) =>
                  setAction((previous) => ({
                    ...previous,
                    note: e.target.value,
                  }))
                }
              />
            </label>
            <button type="button" disabled={busy} onClick={report}>
              Send report
            </button>
          </div>
        ) : null}
      </details>
      {/* Always on the page: a status added with its text may not be read out. */}
      <p role="status">{message}</p>
    </>
  );
}
