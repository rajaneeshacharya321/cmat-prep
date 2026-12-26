"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { saveSheet } from "@/lib/desk";
import { errorMessage, parseExplanation, parseTyped } from "@/lib/exam-screen";
import type {
  PracticeQuestion,
  PracticeResult,
  PracticeSection,
} from "@/lib/practice-api";
import { practiceRunSheet } from "@/lib/topic-practice";
import { weakestSection, type SectionScore } from "@/lib/weak-section";

const MathText = dynamic(() =>
  import("@/components/content/math-text").then((module) => module.MathText),
);

const LETTERS = ["A", "B", "C", "D"];
const SECONDS_EACH = 60;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new Error("network");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "server_error");
  return body as T;
}

const codeFrom = (error: unknown) =>
  error instanceof Error ? error.message : "server_error";

type Run = {
  label: string;
  items: PracticeQuestion[];
  index: number;
  picked: number | null;
  typed: string;
  result: PracticeResult | null;
  marks: boolean[];
  left: number | null;
  done: boolean;
};

export function PracticeRunner() {
  const [sections, setSections] = useState<PracticeSection[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [scores, setScores] = useState<SectionScore[]>([]);
  const [count, setCount] = useState(10);
  const [timed, setTimed] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call<{ sections: PracticeSection[] }>("/api/practice").then(
      (body) => {
        setSections(body.sections);
        setProblem(null);
      },
      (error) => setProblem(codeFrom(error)),
    );
  }, []);
  useEffect(load, [load]);

  // Only a hint: practice works the same if the record cannot be read.
  useEffect(() => {
    call<{ sections: SectionScore[] }>("/api/progress").then(
      (body) => setScores(body.sections),
      () => {},
    );
  }, []);

  const finish = useCallback((current: Run) => {
    // Unanswered questions count as wrong on the desk record.
    saveSheet(
      practiceRunSheet(
        current.label,
        current.items.map((item) => ({ category: item.section, answer: 1 })),
        current.items.map((_, i) => (current.marks[i] ? 1 : 0)),
        Date.now(),
      ),
    );
    setRun({ ...current, done: true });
  }, []);

  useEffect(() => {
    if (!run || run.done || run.left === null) return;
    const timer = setTimeout(() => {
      if ((run.left ?? 0) <= 1) finish({ ...run, left: 0 });
      else setRun({ ...run, left: (run.left ?? 0) - 1 });
    }, 1000);
    return () => clearTimeout(timer);
  }, [run, finish]);

  async function start(section: string | null) {
    setBusy(true);
    setProblem(null);
    try {
      const query = new URLSearchParams({ count: String(count) });
      if (section) query.set("section", section);
      const { questions } = await call<{ questions: PracticeQuestion[] }>(
        `/api/practice?${query}`,
      );
      if (questions.length) {
        setRun({
          label: section ?? "Mixed",
          items: questions,
          index: 0,
          picked: null,
          typed: "",
          result: null,
          marks: [],
          left: timed ? questions.length * SECONDS_EACH : null,
          done: false,
        });
      } else load();
    } catch (error) {
      setProblem(codeFrom(error));
    }
    setBusy(false);
  }

  async function check(current: Run) {
    const item = current.items[current.index];
    if (!item) return;
    const number =
      item.kind === "numeric" ? (parseTyped(current.typed) ?? null) : null;
    if (item.kind === "numeric" ? number === null : current.picked === null) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await call<PracticeResult>("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testId: item.testId,
          position: item.position,
          chosen: item.kind === "numeric" ? null : current.picked,
          number,
        }),
      });
      // Keep the clock that ran while the answer was being marked.
      setRun((latest) =>
        latest && !latest.done && latest.index === current.index
          ? {
              ...latest,
              result,
              marks: [...latest.marks, result.right],
            }
          : latest,
      );
    } catch (error) {
      setProblem(codeFrom(error));
    }
    setBusy(false);
  }

  const notice = problem ? (
    <p role="alert">
      {errorMessage(problem)}{" "}
      {problem === "not_signed_in" ? (
        <Link className="underline" href="/sign-in">
          Sign in
        </Link>
      ) : (
        <button type="button" className="underline" onClick={load}>
          Try again
        </button>
      )}
    </p>
  ) : null;

  const box = "mt-8 rounded-xl border bg-card p-5 sm:p-6";
  const button =
    "rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50";

  if (!run) {
    const weak = weakestSection(
      scores,
      (sections ?? []).map((s) => s.section),
    );
    return (
      <section className={box} aria-label="Start practice">
        {notice}
        {sections === null ? (
          problem ? null : (
            <p role="status">Loading practice…</p>
          )
        ) : sections.length === 0 ? (
          <p role="status">
            No questions are open for practice yet. Please check back soon.
          </p>
        ) : (
          <>
            <h2 className="text-lg font-semibold">Start practising</h2>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <label>
                Questions{" "}
                <select
                  className="rounded-md border bg-card px-2 py-1"
                  value={count}
                  onChange={(event) => setCount(Number(event.target.value))}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={timed}
                  onChange={(event) => setTimed(event.target.checked)}
                />{" "}
                Timed (1 minute each)
              </label>
            </div>
            {weak ? (
              <p className="mt-4 text-sm">
                Weakest in your tests:{" "}
                <span className="capitalize">{weak.section}</span> (
                {weak.percent}% right).{" "}
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => start(weak.section)}
                >
                  Practise it
                </button>
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => start(null)}
              >
                Mixed practice
              </button>
              {sections.map((s) => (
                <button
                  type="button"
                  className={button}
                  key={s.section}
                  disabled={busy}
                  onClick={() => start(s.section)}
                >
                  <span className="capitalize">{s.section}</span> ({s.count})
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    );
  }

  if (run.done) {
    const right = run.marks.filter(Boolean).length;
    return (
      <section className={box} aria-label="Practice result">
        <h2 className="text-lg font-semibold" role="status">
          You got {right} of {run.items.length}
        </h2>
        {run.left === 0 ? <p>Time ran out.</p> : null}
        <button
          type="button"
          className={`${button} mt-4`}
          onClick={() => setRun(null)}
        >
          Practise again
        </button>
      </section>
    );
  }

  const item = run.items[run.index];
  if (!item) return null;
  const explanation = parseExplanation(run.result?.explanation);
  const last = run.index === run.items.length - 1;
  const key =
    item.kind === "numeric"
      ? run.result?.correctNumber
      : LETTERS[run.result?.correct ?? -1];

  return (
    <section className={box} aria-label="Practice question">
      {notice}
      <p className="text-sm text-muted-foreground">
        Question {run.index + 1} of {run.items.length} ·{" "}
        <span className="capitalize">{item.section}</span>
        {run.left !== null ? (
          <span role="timer">
            {" "}
            · {Math.floor(run.left / 60)}:
            {String(run.left % 60).padStart(2, "0")} left
          </span>
        ) : null}
      </p>
      <fieldset key={run.index} disabled={run.result !== null} className="mt-3">
        <legend>
          <MathText text={item.stem} />
        </legend>
        {item.kind === "numeric" ? (
          <p className="mt-3">
            <input
              className="rounded-md border px-3 py-2"
              inputMode="decimal"
              aria-label={
                item.unit ? `Your answer in ${item.unit}` : "Your answer"
              }
              value={run.typed}
              onChange={(event) =>
                setRun({ ...run, typed: event.target.value })
              }
            />{" "}
            {item.unit}
          </p>
        ) : (
          item.options?.map((option, i) => (
            <label className="mt-2 flex gap-2 rounded-lg border p-3" key={i}>
              <input
                type="radio"
                name="practice"
                checked={run.picked === i}
                onChange={() => setRun({ ...run, picked: i })}
              />
              <span>
                {LETTERS[i]}. <MathText text={option} />
              </span>
            </label>
          ))
        )}
      </fieldset>
      {run.result ? (
        <div className="mt-4" role="status">
          <p className="font-semibold">
            {run.result.right ? "Correct." : `Not correct. Answer: ${key}`}
          </p>
          {explanation ? (
            <div className="mt-2 text-sm">
              <MathText text={explanation.answer_line} />
              <ol className="ml-5 list-decimal">
                {explanation.method.map((step, i) => (
                  <li key={i}>
                    <MathText text={step} />
                  </li>
                ))}
              </ol>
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
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {run.result ? (
          <button
            type="button"
            className={button}
            onClick={() =>
              last
                ? finish(run)
                : setRun({
                    ...run,
                    index: run.index + 1,
                    picked: null,
                    typed: "",
                    result: null,
                  })
            }
          >
            {last ? "See score" : "Next question"}
          </button>
        ) : (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => check(run)}
          >
            Check answer
          </button>
        )}
        <button type="button" className={button} onClick={() => setRun(null)}>
          Stop
        </button>
      </div>
    </section>
  );
}
