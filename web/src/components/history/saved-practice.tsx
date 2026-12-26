"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { DAILY_GOAL, saveSheet } from "@/lib/desk";
import { parseExplanation, parseTyped } from "@/lib/exam-screen";
import { saveAnswers } from "@/lib/mistake-notebook";
import { VERDICT_TEXT } from "@/lib/mistake-practice";
import {
  pickSavedPractice,
  type SavedPick,
  judgeSavedQuestion,
} from "@/lib/saved-practice";
import type { SavedQuestion } from "@/lib/saved-questions-api";
import { practiceRunSheet } from "@/lib/topic-practice";

const MathText = dynamic(() =>
  import("@/components/content/math-text").then((module) => module.MathText),
);

type Run = {
  items: SavedPick[];
  index: number;
  picked: number | null;
  typed: string;
  verdict: ReturnType<typeof judgeSavedQuestion> | null;
  answers: number[];
  right: number;
  kept: boolean;
  notice: string | null;
};
type Bookmark = { questionId: string };

export function SavedPractice({
  saved,
  texts,
}: {
  saved: readonly Bookmark[];
  texts: Readonly<Record<string, SavedQuestion>>;
}) {
  const pool = useMemo(
    () => pickSavedPractice(saved, texts, DAILY_GOAL),
    [saved, texts],
  );
  const [run, setRun] = useState<Run | null>(null);

  function submit(
    current: Run,
    picked: number | null,
    typed: string,
    now: number,
  ) {
    const item = current.items[current.index];
    if (item.question.kind === "choice" && picked === null) {
      setRun({ ...current, notice: "Choose an option first." });
      return;
    }
    const numeric = item.question.kind === "numeric" ? parseTyped(typed) : null;
    if (item.question.kind === "numeric" && numeric === null) {
      setRun({ ...current, notice: "Type an answer first." });
      return;
    }
    if (item.question.kind === "numeric" && numeric === undefined) {
      setRun({ ...current, notice: "Type a valid number." });
      return;
    }
    const verdict = judgeSavedQuestion(item.question, picked, typed);
    if (verdict === "empty" || verdict === "unknown") {
      setRun({ ...current, notice: VERDICT_TEXT[verdict] });
      return;
    }
    const answer = item.question.kind === "numeric" ? numeric : picked;
    if (answer === null || answer === undefined) return;
    const answers = [...current.answers, answer];
    const right = current.right + (verdict === "right" ? 1 : 0);
    let kept = saveAnswers(
      [{ id: item.id, category: "Saved", correct: verdict === "right" }],
      now,
    );
    if (current.index === current.items.length - 1) {
      kept =
        saveSheet(practiceRunSheet("Saved", current.items, answers, now)) &&
        kept;
    }
    setRun({
      ...current,
      picked,
      typed,
      verdict,
      answers,
      right,
      kept: current.kept && kept,
      notice: null,
    });
  }

  return (
    <section className="xm-card" aria-labelledby="saved-practice-title">
      <h3 id="saved-practice-title">Practice saved questions</h3>
      {!run ? (
        pool.length ? (
          <>
            <p>{`Practise up to ${pool.length} questions saved from your finished tests.`}</p>
            <button
              type="button"
              onClick={() =>
                setRun({
                  items: pool,
                  index: 0,
                  picked: null,
                  typed: "",
                  verdict: null,
                  answers: [],
                  right: 0,
                  kept: true,
                  notice: null,
                })
              }
            >
              Start saved-question practice
            </button>
          </>
        ) : (
          <p role="status">
            Saved question text is not available for practice yet.
          </p>
        )
      ) : (
        (() => {
          const item = run.items[run.index];
          const q = item.question;
          const explanation = parseExplanation(q.explanation);
          const correctAnswer =
            q.kind === "numeric"
              ? `${q.correctNumber}${q.unit ? ` ${q.unit}` : ""}`
              : q.options[q.correct ?? -1];
          return (
            <>
              <p>{`Question ${run.index + 1} of ${run.items.length}`}</p>
              <p>
                <small>Saved</small>
              </p>
              <p id="saved-question-prompt">
                <MathText text={q.stem} />
              </p>
              {q.kind === "choice" ? (
                <div role="group" aria-labelledby="saved-question-prompt">
                  {q.options.map((option, index) => (
                    <button
                      key={`${item.id}-${index}`}
                      type="button"
                      disabled={run.verdict !== null}
                      aria-pressed={run.picked === index}
                      onClick={() => submit(run, index, "", Date.now())}
                    >
                      <MathText text={option} />
                    </button>
                  ))}
                </div>
              ) : (
                <label>
                  Your answer{q.unit ? ` (${q.unit})` : ""}
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-describedby="saved-question-prompt"
                    value={run.typed}
                    disabled={run.verdict !== null}
                    onChange={(event) =>
                      setRun({
                        ...run,
                        typed: event.target.value,
                        notice: null,
                      })
                    }
                  />
                  {run.verdict === null ? (
                    <button
                      type="button"
                      onClick={() => submit(run, null, run.typed, Date.now())}
                    >
                      Check answer
                    </button>
                  ) : null}
                </label>
              )}
              {run.notice ? <p role="alert">{run.notice}</p> : null}
              {run.verdict !== null ? (
                <div role="status">
                  <p>{VERDICT_TEXT[run.verdict]}</p>
                  <p>
                    Correct answer: <MathText text={correctAnswer} />
                  </p>
                  {explanation ? (
                    <details>
                      <summary>Explanation</summary>
                      <p>
                        <MathText text={explanation.answer_line} />
                      </p>
                      {explanation.method.length ? (
                        <ol>
                          {explanation.method.map((step, index) => (
                            <li key={index}>
                              <MathText text={step} />
                            </li>
                          ))}
                        </ol>
                      ) : null}
                      {explanation.shortcut ? (
                        <p>
                          Shortcut: <MathText text={explanation.shortcut} />
                        </p>
                      ) : null}
                      {explanation.trap ? (
                        <p>
                          Common trap: <MathText text={explanation.trap} />
                        </p>
                      ) : null}
                    </details>
                  ) : null}
                  {run.index === run.items.length - 1 ? (
                    <p>
                      <strong>{`${run.right} of ${run.items.length} right.`}</strong>
                    </p>
                  ) : null}
                </div>
              ) : null}
              {!run.kept ? (
                <p role="alert">
                  This browser could not save all practice progress.
                </p>
              ) : null}
              <div className="xm-row">
                {run.verdict !== null && run.index < run.items.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setRun({
                        ...run,
                        index: run.index + 1,
                        picked: null,
                        typed: "",
                        verdict: null,
                        notice: null,
                      })
                    }
                  >
                    Next question
                  </button>
                ) : null}
                {run.verdict !== null && run.index === run.items.length - 1 ? (
                  <button type="button" onClick={() => setRun(null)}>
                    Finish practice
                  </button>
                ) : null}
                <button type="button" onClick={() => setRun(null)}>
                  Stop practice
                </button>
              </div>
            </>
          );
        })()
      )}
    </section>
  );
}
