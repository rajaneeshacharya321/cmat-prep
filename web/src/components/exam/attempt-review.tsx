"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { markOf } from "@/lib/attempt-marks";
import type { AttemptQuestion, AttemptView } from "@/lib/attempt-run";
import { loadBookmarks } from "@/lib/bookmark-client";
import { parseExplanation } from "@/lib/exam-screen";
import { QuestionActions } from "./question-actions";

const LETTERS = ["A", "B", "C", "D"];
const WORDS = { right: "Right", wrong: "Wrong", blank: "Not answered" };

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
      do {
        const page = await loadBookmarks(before);
        if (!live || !page.ok) return;
        setSaved(
          (all) =>
            new Set([...all, ...page.value.items.map((b) => b.questionId)]),
        );
        before = page.value.next;
      } while (before !== null);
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
  const named = (index: number | null | undefined) =>
    index == null ? "none" : LETTERS[index];
  return (
    <>
      {view.status === "expired" ? <p>Time ran out on this attempt.</p> : null}
      <div className="xm-card">
        <p className="xm-clock">Score: {result.score}</p>
        <p>
          {result.correct} right · {result.wrong} wrong · {result.blank} not
          answered
        </p>
        <ul>
          {Object.entries(result.sections).map(([name, s]) => (
            <li key={name}>
              {name}: {s.correct} of {s.total} right, {s.wrong} wrong
            </li>
          ))}
        </ul>
      </div>
      <ol>
        {view.questions.map((q, index) => {
          const outcome = markOf(q);
          const why = parseExplanation(q.explanation);
          return (
            <li key={q.position} className="xm-card">
              <p className="xm-stem">
                {index + 1}. {q.stem}
              </p>
              {q.options.length ? (
                <ul>
                  {q.options.map((option, i) => (
                    <li key={i}>
                      {LETTERS[i]}. {option}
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
              {why ? (
                <details>
                  <summary>Explanation</summary>
                  <p>{why.answer_line}</p>
                  <ul>
                    {why.method.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                  {why.shortcut ? <p>Shortcut: {why.shortcut}</p> : null}
                  {why.trap ? <p>Watch for: {why.trap}</p> : null}
                </details>
              ) : null}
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
        <Link href="/tests">Back to the tests</Link>
      </p>
    </>
  );
}
