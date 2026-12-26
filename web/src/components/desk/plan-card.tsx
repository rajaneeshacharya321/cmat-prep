"use client";

import { type CSSProperties, useState, useSyncExternalStore } from "react";
import Link from "next/link";

import { DAILY_GOAL, saveSheet, type Sheet, todayCount } from "@/lib/desk";
import { readExamDate, watchExamDate } from "@/lib/exam-date";
import { saveAnswers } from "@/lib/mistake-notebook";
import { pickPractice } from "@/lib/practice-pick";
import { questionId, samplePaper } from "@/lib/sample-test";
import {
  parseStudyProfile,
  readStudyProfileRaw,
  watchStudyProfile,
} from "@/lib/study-profile";
import { buildStudyPlan, planDayLabel, planLine } from "@/lib/study-plan";
import { practiceRunSheet } from "@/lib/topic-practice";

import { Question } from "./question";

const categories = Array.from(new Set(samplePaper.map((q) => q.category)));
const pool = samplePaper.map((q) => ({ ...q, id: questionId(q.prompt) }));

type Run = {
  category: string;
  items: typeof pool;
  index: number;
  picked: number | null;
  right: number;
  answers: number[];
  // False once something could not be saved.
  kept: boolean;
};

// Outside the component: these read the clock or the dice at the click.
function start(category: string): Run {
  const items = pickPractice(pool, { kind: "topic", category }, DAILY_GOAL);
  return {
    category,
    items,
    index: 0,
    picked: null,
    right: 0,
    answers: [],
    kept: true,
  };
}

function startMixed(): Run {
  const items = pickPractice(pool, { kind: "mixed" }, DAILY_GOAL);
  return {
    category: "Mixed",
    items,
    index: 0,
    picked: null,
    right: 0,
    answers: [],
    kept: true,
  };
}

function pick(run: Run, picked: number): Run {
  const item = run.items[run.index];
  const correct = picked === item.answer;
  const right = run.right + (correct ? 1 : 0);
  const answers = [...run.answers, picked];
  // Each miss is kept at once, so leaving halfway loses none.
  let kept = saveAnswers(
    [{ id: item.id, category: item.category, correct }],
    Date.now(),
  );
  if (run.index === run.items.length - 1) {
    const sheet = practiceRunSheet(
      run.category,
      run.items,
      answers,
      Date.now(),
    );
    kept = saveSheet(sheet) && kept;
  }
  return { ...run, picked, right, answers, kept: kept && run.kept };
}

// The study plan (T-073): rebuilt from the sheets and the exam date each time.
export function PlanCard({ sheets, now }: { sheets: Sheet[]; now: number }) {
  const examDate = useSyncExternalStore(
    watchExamDate,
    readExamDate,
    () => null,
  );
  const [run, setRun] = useState<Run | null>(null);
  const profile = useSyncExternalStore(
    watchStudyProfile,
    readStudyProfileRaw,
    () => "",
  );
  const { dailyMinutes } = parseStudyProfile(profile);
  const plan = buildStudyPlan({
    categories,
    sheets,
    examDate,
    now,
    dailyMinutes,
  });
  const count = todayCount(sheets, now);
  const today = plan.days[0];
  const topics = today ? [today.category, ...(today.extra ?? [])] : [];
  const last = run !== null && run.index === run.items.length - 1;
  return (
    <section
      className="desk-card"
      data-card="plan"
      aria-labelledby="desk-plan"
      style={{ "--i": 4 } as CSSProperties}
    >
      <h2 id="desk-plan">Study plan</h2>
      <p className="desk-sub">{planLine(plan.daysLeft)}</p>
      {plan.days.length > 0 && (
        <ol className="desk-plan">
          {plan.days.map((day, i) => {
            const done = i === 0 && count >= day.questions;
            return (
              <li key={day.date} data-today={i === 0} data-done={done}>
                <b>{planDayLabel(day.date, now)}</b>
                <span>{[day.category, ...(day.extra ?? [])].join(", ")}</span>
                <small>
                  {done ? "daily goal done" : `${day.questions} questions`}
                </small>
              </li>
            );
          })}
        </ol>
      )}
      <p className="desk-row">
        <Link className="desk-btn" href="/study-plan">
          View full plan
        </Link>
      </p>
      {run === null && pool.length > 0 && (
        <p className="desk-row">
          {topics.map((topic) => (
            <button
              key={topic}
              type="button"
              className="desk-btn"
              onClick={() => setRun(start(topic))}
            >
              {`Practise ${topic} now`}
            </button>
          ))}
          <button
            type="button"
            className="desk-btn"
            onClick={() => setRun(startMixed())}
          >
            Practise mixed questions now
          </button>
        </p>
      )}
      {run && (
        <div className="desk-review">
          <p className="desk-sub">{`Question ${run.index + 1} of ${run.items.length}`}</p>
          <Question
            key={run.items[run.index].id}
            question={run.items[run.index]}
            picked={run.picked}
            onPick={(option) => setRun(pick(run, option))}
          />
          {last && run.picked !== null && (
            <p>
              <strong>{`${run.right} of ${run.items.length} right.`}</strong>
            </p>
          )}
          {!run.kept && (
            <p>This browser blocks storage, so not all was saved.</p>
          )}
          <p className="desk-row">
            {!last && run.picked !== null && (
              <button
                type="button"
                className="desk-btn"
                onClick={() =>
                  setRun({ ...run, index: run.index + 1, picked: null })
                }
              >
                Next question
              </button>
            )}
            <button
              type="button"
              className="desk-btn"
              onClick={() => setRun(null)}
            >
              {last && run.picked !== null ? "Close" : "Stop"}
            </button>
          </p>
        </div>
      )}
    </section>
  );
}
