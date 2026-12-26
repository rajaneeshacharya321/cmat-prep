"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Problem } from "@/components/exam/problem";
import { codeOf, parseExplanation } from "@/lib/exam-screen";
import { historyDay } from "@/lib/history-dates";
import { judge, VERDICT_TEXT, type Verdict } from "@/lib/mistake-practice";
import type { Mistake } from "@/lib/mistakes-api";
import "@/components/exam/exam.css";

const LETTERS = ["A", "B", "C", "D"];

// The client brings the validation library, so it is loaded when needed (T-171).
const mistakesPage = async (offset: number) =>
  (await import("@/lib/mistakes-client")).fetchMistakes(offset);

function answers(item: Mistake) {
  const named = (index: number | null) =>
    index === null ? "none" : LETTERS[index];
  return item.kind === "numeric"
    ? {
        yours: item.number ?? "none",
        right: item.correctNumber ?? "not available",
      }
    : { yours: named(item.chosen), right: named(item.correct) };
}

// Pick or type an answer before looking. Nothing is saved.
function Retry({ item }: { item: Mistake }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);

  return (
    <fieldset>
      <legend>Answer it again</legend>
      {item.kind === "numeric" ? (
        <label>
          Your number{item.unit ? ` (${item.unit})` : ""}
          <input
            className="xm-number"
            inputMode="decimal"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setVerdict(null);
            }}
          />
        </label>
      ) : (
        item.options.map((option, i) => (
          <label className="xm-option" key={i}>
            <input
              type="radio"
              name={`retry-${item.questionId}`}
              checked={picked === i}
              onChange={() => {
                setPicked(i);
                setVerdict(null);
              }}
            />
            {LETTERS[i]}. {option}
          </label>
        ))
      )}
      <button
        type="button"
        onClick={() => setVerdict(judge(item, picked, typed))}
      >
        Check
      </button>
      <p role="status">{verdict ? VERDICT_TEXT[verdict] : ""}</p>
    </fieldset>
  );
}

export function MistakeList() {
  const [items, setItems] = useState<Mistake[] | null>(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    mistakesPage(0).then(
      (page) => {
        if (!live) return;
        setItems(page.items);
        setTotal(page.total);
      },
      (error: unknown) => {
        if (live) setFailed(codeOf(error));
      },
    );
    return () => {
      live = false;
    };
  }, [round]);

  async function more() {
    if (!items) return;
    setBusy(true);
    setNotice(null);
    try {
      const page = await mistakesPage(items.length);
      // A test finished in another tab moves the pages: skip what is shown.
      const shown = new Set(items.map((item) => item.questionId));
      setItems([
        ...items,
        ...page.items.filter((item) => !shown.has(item.questionId)),
      ]);
      setTotal(page.items.length ? page.total : items.length);
    } catch {
      setNotice("More questions could not be loaded. Try again.");
    }
    setBusy(false);
  }

  if (failed) {
    return (
      <Problem
        code={failed}
        onRetry={() => {
          setFailed(null);
          setRound((n) => n + 1);
        }}
      />
    );
  }
  if (!items) return <p role="status">Loading your questions…</p>;
  if (!items.length) {
    return (
      <p>
        Nothing to go over. Questions you get wrong or leave blank in a{" "}
        <Link href="/tests">test</Link> or in{" "}
        <Link href="/practice">practice</Link> appear here.
      </p>
    );
  }
  return (
    <>
      <p role="status">
        {total} {total === 1 ? "question" : "questions"} to go over.
      </p>
      <ol>
        {items.map((item) => {
          const { yours, right } = answers(item);
          const why = parseExplanation(item.explanation);
          return (
            <li key={item.questionId} className="xm-card">
              <p>
                {item.section} · {historyDay(item.missedAt)}
              </p>
              <p className="xm-stem">{item.stem}</p>
              {item.options.length ? (
                <ul>
                  {item.options.map((option, i) => (
                    <li key={i}>
                      {LETTERS[i]}. {option}
                    </li>
                  ))}
                </ul>
              ) : null}
              <Retry item={item} />
              <details>
                <summary>Show the answer</summary>
                <p>
                  <strong>
                    {item.outcome === "blank" ? "Not answered" : "Wrong"}
                  </strong>
                  . Your answer: {yours}. Correct: {right}
                  {item.unit ? ` ${item.unit}` : ""}.
                </p>
                {why ? (
                  <>
                    <p>{why.answer_line}</p>
                    <ul>
                      {why.method.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                    {why.shortcut ? <p>Shortcut: {why.shortcut}</p> : null}
                    {why.trap ? <p>Watch for: {why.trap}</p> : null}
                  </>
                ) : null}
              </details>
            </li>
          );
        })}
      </ol>
      {notice ? <p role="alert">{notice}</p> : null}
      {items.length < total ? (
        <button type="button" onClick={more} disabled={busy}>
          Show more
        </button>
      ) : null}
    </>
  );
}
