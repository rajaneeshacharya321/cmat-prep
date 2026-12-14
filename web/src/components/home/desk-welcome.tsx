"use client";

import Link from "next/link";
import { memo, useSyncExternalStore } from "react";
import { parseAttempt, readAttemptRaw } from "@/lib/attempt";
import { parseSheets, readSheetsRaw, welcomeLine } from "@/lib/desk";
import { dayOf, daysUntil, readExamDate } from "@/lib/exam-date";
import { SAMPLE_PAPER_ID, samplePaper } from "@/lib/sample-test";
import "./desk-welcome.css";

const never = () => () => {};

function read(): string {
  const attempt = parseAttempt(
    readAttemptRaw(),
    SAMPLE_PAPER_ID,
    samplePaper.length,
  );
  const day = dayOf(readExamDate());
  const line = welcomeLine(
    parseSheets(readSheetsRaw()).length,
    attempt && {
      answered: attempt.answers.filter((a) => a !== null).length,
      total: samplePaper.length,
    },
    day === null ? null : daysUntil(day, Date.now()),
  );
  return line ?? "";
}

// A returning visitor gets a way back to the desk (D-037). It has no props and
// is memoised, so it is read once per visit: it cannot pop up in the middle of
// the show and push the sheet down.
export const DeskWelcome = memo(function DeskWelcome() {
  const line = useSyncExternalStore(never, read, () => "");
  if (!line) return null;
  return (
    <p className="welcome">
      <span>
        <b>Welcome back.</b> {line}
      </span>
      <Link href="/dashboard">Back to your desk</Link>
    </p>
  );
});
