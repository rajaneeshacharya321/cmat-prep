"use client";

import { type CSSProperties, useState, useSyncExternalStore } from "react";
import {
  parseNotebook,
  readMistakesRaw,
  saveAnswers,
  watchMistakes,
} from "@/lib/mistake-notebook";
import { notebookLine, notebookView } from "@/lib/notebook-view";
import { questionId, samplePaper } from "@/lib/sample-test";
import { Question } from "./question";

const questions = new Map(samplePaper.map((q) => [questionId(q.prompt), q]));
const known = new Set(questions.keys());

// The answered question stays on the card until "Next", although saving the
// answer has already taken it out of the due list.
type Done = { id: string; picked: number; kept: boolean };

// Outside the component: it reads the clock, at the moment of the click.
function saveReview(id: string, category: string, correct: boolean): boolean {
  return saveAnswers([{ id, category, correct }], Date.now());
}

// The mistake notebook (T-072): missed questions come back one at a time.
export function NotebookCard({ now }: { now: number }) {
  const raw = useSyncExternalStore(watchMistakes, readMistakesRaw, () => null);
  const [done, setDone] = useState<Done | null>(null);
  if (raw === null) return null;
  const view = notebookView(parseNotebook(raw), known, now);
  const id = done?.id ?? view.due[0]?.id;
  const question = id ? questions.get(id) : undefined;

  const answer = (picked: number) => {
    if (!id || !question || done) return;
    const kept = saveReview(id, question.category, picked === question.answer);
    setDone({ id, picked, kept });
  };

  return (
    <section
      className="desk-card"
      data-card="notebook"
      aria-labelledby="desk-notebook"
      style={{ "--i": 1 } as CSSProperties}
    >
      <h2 id="desk-notebook">Mistake notebook</h2>
      <p className="desk-sub">{notebookLine(view, now)}</p>
      {question && (
        <div className="desk-review">
          <Question
            key={id}
            question={question}
            picked={done?.picked ?? null}
            onPick={answer}
          />
          {done && !done.kept && (
            <p>This browser blocks storage, so the answer was not saved.</p>
          )}
          {done && (
            <button
              type="button"
              className="desk-btn"
              onClick={() => setDone(null)}
            >
              {view.due.length > 0 ? "Next question" : "Close"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
