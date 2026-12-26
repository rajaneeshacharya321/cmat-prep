"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { markOf } from "@/lib/attempt-marks";
import type { AttemptQuestion, AttemptView } from "@/lib/attempt-run";
import { loadBookmarks } from "@/lib/bookmark-client";
import { formatClock, parseExplanation } from "@/lib/exam-screen";
import { sectionResultRows } from "@/lib/review-summary";
import { slowAnswers } from "@/lib/slow-answers";
import { QuestionActions } from "./question-actions";

const MathText = dynamic(() =>
  import("@/components/content/math-text").then((module) => module.MathText),
);

const LETTERS = ["A", "B", "C", "D"];
const WORDS = { right: "Right", wrong: "Wrong", blank: "Not answered" };

type ReviewExplanation = NonNullable<ReturnType<typeof parseExplanation>>;

function ReviewDetails({ why }: { why: ReviewExplanation }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Explanation</summary>
      {open ? (
        <>
          <p>
            <ReviewText text={why.answer_line} />
          </p>
          <ul>
            {why.method.map((step, i) => (
              <li key={i}>
                <ReviewText text={step} />
              </li>
            ))}
          </ul>
          {why.shortcut ? (
            <p>
              Shortcut: <ReviewText text={why.shortcut} />
            </p>
          ) : null}
          {why.trap ? (
            <p>
              Watch for: <ReviewText text={why.trap} />
            </p>
          ) : null}
        </>
      ) : null}
    </details>
  );
}

function ReviewText({ text }: { text: string }) {
  // Most questions are plain text. Avoid loading the KaTeX chunk unless this
  // particular string contains an explicit math delimiter.
  return text.includes("\\(") || text.includes("\\[") ? (
    <MathText text={text} />
  ) : (
    <span className="whitespace-pre-wrap">{text}</span>
  );
}

// "4.5 units (0.1 either way counts)". A wrong-looking answer can be inside the
// margin, so the margin is shown.
function numberKey({ correctNumber, unit, tolerance }: AttemptQuestion) {
  if (correctNumber == null) return "not available";
  const key = unit ? `${correctNumber} ${unit}` : String(correctNumber);
  return tolerance ? `${key} (${tolerance} either way counts)` : key;
}

export function AttemptReview({ view }: { view: AttemptView }) {
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const result = view.result;

  // Which of these are saved already. If this fails the buttons still work:
  // saving a saved question changes nothing.
  useEffect(() => {
    let live = true;
    async function load() {
      let before: string | null = null;
      const loaded = new Set<string>();
      do {
        const page = await loadBookmarks(before);
        if (!live) return;
        if (!page.ok) break;
        for (const bookmark of page.value.items) {
          loaded.add(bookmark.questionId);
        }
        before = page.value.next;
      } while (before !== null);
      // Merged, so a question saved while the list was loading stays marked.
      if (live && loaded.size) setSaved((all) => new Set([...all, ...loaded]));
    }
    void load();
    return () => {
      live = false;
    };
  }, []);

  function onSaved(questionId: string, on: boolean) {
    setSaved((all) => {
      const next = new Set(all);
      if (on) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
  }

  if (!result) return null;
  const marking =
    typeof result.marksPerCorrect === "number" &&
    typeof result.marksLostPerWrong === "number"
      ? {
          marksPerCorrect: result.marksPerCorrect,
          marksLostPerWrong: result.marksLostPerWrong,
        }
      : undefined;
  const sections = sectionResultRows(
    result.sections,
    marking,
    view.questions,
    view.timingTracked,
  );
  const named = (index: number | null | undefined) =>
    index == null ? "none" : LETTERS[index];
  const slow = view.timingTracked ? slowAnswers(view) : null;
  return (
    <>
      {view.status === "expired" ? <p>Time ran out on this attempt.</p> : null}
      <div className="xm-card">
        <p className="xm-clock">Score: {result.score}</p>
        <p>
          {result.correct} right · {result.wrong} wrong · {result.blank} not
          answered
        </p>
        <h2>By section</h2>
        <ul aria-label="Section results">
          {sections.map((section) => (
            <li key={section.section}>
              <strong>{section.section}</strong>: {section.right}/
              {section.total} right · {section.wrong} wrong · {section.blank}{" "}
              blank · {Math.round(section.share * 100)}% right
              {section.marks === undefined
                ? ""
                : ` · ${section.marks.toFixed(2)} marks`}
              {section.averageSeconds === undefined
                ? ""
                : ` · ${formatClock(section.averageSeconds)} avg/question`}
            </li>
          ))}
        </ul>
        {!view.timingTracked ? (
          <p className="text-sm text-muted-foreground">
            Per-question time was not recorded for this attempt.
          </p>
        ) : null}
        {slow?.numbers.length ? (
          <p>
            Slow ones (over one and a half times the {formatClock(slow.each)}{" "}
            the test allows for each):{" "}
            {slow.numbers.map((number) => (
              <a key={number} className="mr-3" href={`#question-${number}`}>
                Question {number}
              </a>
            ))}
          </p>
        ) : null}
      </div>
      <ol>
        {view.questions.map((q, index) => {
          const outcome = markOf(q);
          const why = parseExplanation(q.explanation);
          return (
            <li
              key={q.position}
              id={`question-${index + 1}`}
              className="xm-card"
            >
              <p className="xm-stem">
                {index + 1}. <ReviewText text={q.stem} />
              </p>
              {view.timingTracked ? (
                <p className="text-sm text-muted-foreground">
                  Time spent: {formatClock(q.secondsSpent ?? 0)}
                </p>
              ) : null}
              {q.options.length ? (
                <ul>
                  {q.options.map((option, i) => (
                    <li key={i}>
                      {LETTERS[i]}. <ReviewText text={option} />
                    </li>
                  ))}
                </ul>
              ) : null}
              <p>
                <strong>{outcome ? WORDS[outcome] : "Not marked"}</strong>. Your
                answer:{" "}
                {q.kind === "numeric" ? (q.number ?? "none") : named(q.chosen)}.
                Correct:{" "}
                {q.kind === "numeric" ? numberKey(q) : named(q.correct)}.
              </p>
              {why ? <ReviewDetails why={why} /> : null}
              {q.questionId ? (
                <QuestionActions
                  questionId={q.questionId}
                  attemptId={view.id}
                  number={index + 1}
                  saved={saved.has(q.questionId)}
                  onSaved={onSaved}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
      <p>
        <Link href="/tests" prefetch={false}>
          Back to the tests
        </Link>
      </p>
    </>
  );
}
