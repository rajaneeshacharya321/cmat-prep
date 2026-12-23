import type { CSSProperties } from "react";

import { Scribble } from "@/components/look/scribble";
import type { OmrLayout } from "@/lib/omr-sheet";
import { rovingGroup, stopIndex } from "@/lib/roving";
import { paletteState } from "@/lib/sample-test";
import { drawDelay, type Plan } from "@/lib/sheet-effects";

const LETTERS = ["A", "B", "C", "D"] as const;

type Props = {
  layout: OmrLayout;
  // Which question sits on each live row (rows are counted from 0).
  questionAt: ReadonlyMap<number, number>;
  // The place of each question among the live rows: the red pen's turn.
  ranks: readonly number[];
  plan: Plan;
  answers: readonly (number | null)[];
  // The seed of each question's scribble: a new one for every fill (T-126).
  seeds: readonly number[];
  flags: readonly boolean[];
  seen: readonly boolean[];
  keys: readonly number[];
  current: number;
  // The question whose row blinks: it was just ticked on the question paper.
  flash?: number | null;
  // Bubbles can be clicked while the test runs.
  open: boolean;
  // The red pen has started: live rows get a tick or a cross.
  marked: boolean;
  // The scan is over: the right answer is ringed on every live row.
  showKeys: boolean;
  onPick: (question: number, option: number, bubble: HTMLElement) => void;
  onJump: (question: number) => void;
};

// The columns of the answer sheet (D-033). Only the rows the paper uses are
// drawn (D-048), numbered like the paper's questions (D-049).
export function OmrSheet({
  layout,
  questionAt,
  ranks,
  plan,
  answers,
  seeds,
  flags,
  seen,
  keys,
  current,
  flash = null,
  open,
  marked,
  showKeys,
  onPick,
  onJump,
}: Props) {
  return (
    <div className="omr-grid">
      {layout.sections.map((section) => (
        <section className="omr-col" key={section.id} aria-label={section.name}>
          <h3>{section.name}</h3>
          <ol>
            {Array.from({ length: section.count }, (_, k) => {
              const row = section.start + k;
              const question = questionAt.get(row);
              if (question === undefined) return null;
              const right = answers[question] === keys[question];
              return (
                <li
                  className="omr-row"
                  data-live="true"
                  data-q={question}
                  data-state={paletteState(
                    seen[question],
                    answers[question],
                    flags[question],
                  )}
                  data-current={question === current}
                  data-flash={question === flash}
                  data-mark={marked ? (right ? "right" : "wrong") : undefined}
                  key={row}
                  {...rovingGroup}
                  style={
                    {
                      "--d": `${drawDelay(ranks[question], plan)}ms`,
                      "--draw": `${plan.draw}ms`,
                    } as CSSProperties
                  }
                >
                  <button
                    type="button"
                    className="omr-no"
                    tabIndex={open ? -1 : 0}
                    aria-label={`Go to question ${question + 1}`}
                    onClick={() => onJump(question)}
                  >
                    {question + 1}
                  </button>
                  {LETTERS.map((letter, option) => (
                    <button
                      type="button"
                      className="omr-b"
                      key={letter}
                      data-o={option}
                      data-first={option === 0}
                      tabIndex={stopIndex(option, answers[question])}
                      data-key={showKeys && keys[question] === option}
                      aria-label={`Question ${question + 1}, option ${letter}`}
                      aria-pressed={answers[question] === option}
                      disabled={!open}
                      onClick={(event) =>
                        onPick(question, option, event.currentTarget)
                      }
                    >
                      {letter}
                      {answers[question] === option && (
                        <Scribble
                          key={seeds[question]}
                          seed={seeds[question]}
                        />
                      )}
                    </button>
                  ))}
                  <span className="omr-mk" aria-hidden="true">
                    <svg viewBox="0 0 48 48">
                      <path
                        className="tick"
                        pathLength={100}
                        d="M6 26l12 12L42 8"
                      />
                      <path
                        className="cross"
                        pathLength={100}
                        d="M8 8l32 32M40 8L8 40"
                      />
                    </svg>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
