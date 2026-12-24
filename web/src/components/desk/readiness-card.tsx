import type { CSSProperties } from "react";

import { readiness } from "@/lib/readiness";
import type { Sheet } from "@/lib/desk";

function missingText(needSheets: number, needQuestions: number): string {
  const missing = [
    needSheets > 0
      ? `${needSheets} more ${needSheets === 1 ? "sheet" : "sheets"}`
      : "",
    needQuestions > 0
      ? `${needQuestions} more ${needQuestions === 1 ? "question" : "questions"}`
      : "",
  ].filter(Boolean);

  return `Need ${missing.join(" and ")} before a range is shown.`;
}

export function ReadinessCard({ sheets }: { sheets: Sheet[] }) {
  const result = readiness(sheets);

  return (
    <section
      className="desk-card"
      data-card="readiness"
      data-ready={result.ready}
      aria-labelledby="desk-readiness"
      style={{ "--i": 6 } as CSSProperties}
    >
      <h2 id="desk-readiness">Practice range</h2>
      {result.ready ? (
        <>
          <p
            className="desk-range"
            aria-label={`${result.low} to ${result.high} percent`}
          >
            {result.low}–{result.high}%
          </p>
          <p className="desk-sub">
            90% Wilson interval across {result.sheets} recent sheets (
            {result.questions} questions). This is the share of practice
            questions answered right, not a predicted CMAT score.
          </p>
        </>
      ) : (
        <>
          <p className="desk-sub">
            No range yet. We need at least 3 valid sheets and 50 questions.
          </p>
          <p>{missingText(result.needSheets, result.needQuestions)}</p>
        </>
      )}
    </section>
  );
}
