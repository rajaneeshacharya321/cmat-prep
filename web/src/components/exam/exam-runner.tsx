"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AttemptClient } from "@/lib/attempt-client";
import type { AttemptQuestion, AttemptView } from "@/lib/attempt-run";
import { addQuestionSeconds } from "@/lib/question-time";
import { codeOf, formatClock, parseTyped } from "@/lib/exam-screen";
import { rovingGroup } from "@/lib/roving";
import {
  browserStore,
  mergeUnsent,
  readUnsent,
  writeUnsent,
} from "@/lib/pending-store";
import { AttemptReview } from "./attempt-review";
import { Problem } from "./problem";
import "./exam.css";

const LETTERS = ["A", "B", "C", "D"];

type Screen = {
  view: AttemptView;
  questions: AttemptQuestion[];
  unsaved: number;
  left: number;
};

type ActiveQuestionTime = {
  position: number | null;
  seconds: number;
  startedAt: number | null;
  visible: boolean;
};

export function ExamRunner() {
  const { id } = useParams<{ id: string }>();
  const client = useRef<AttemptClient | null>(null);
  const busy = useRef(false);
  const kept = useRef("[]");
  const activeTime = useRef<ActiveQuestionTime>({
    position: null,
    seconds: 0,
    startedAt: null,
    visible: false,
  });
  const [screen, setScreen] = useState<Screen | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [round, setRound] = useState(0);

  const show = useCallback(() => {
    const current = client.current;
    if (!current?.view) return;
    // Every change and every save passes here, so the browser copy stays true.
    // Written only when this tab's own list changes: an idle second tab must
    // not wipe what another tab is still holding.
    const open = current.view.status === "in_progress";
    const changes = open ? current.changes : [];
    const text = JSON.stringify(changes);
    if (!open || text !== kept.current) {
      if (open) mergeUnsent(browserStore(), current.view.id, changes);
      else writeUnsent(browserStore(), current.view.id, changes);
      kept.current = text;
    }
    setScreen({
      view: current.view,
      questions: current.questions,
      unsaved: current.unsaved,
      left: current.secondsLeft(),
    });
  }, []);

  const recordTime = useCallback((now = Date.now(), force = false) => {
    const clock = activeTime.current;
    if (clock.position === null || clock.startedAt === null) return;
    if (!clock.visible && !force) return;
    const current = client.current;
    if (current?.view?.status !== "in_progress" || !current.view.timingTracked)
      return;
    const question = current.questions.find(
      (item) => item.position === clock.position,
    );
    if (!question) return;
    clock.seconds = addQuestionSeconds(clock.seconds, clock.startedAt, now);
    clock.startedAt = now;
    current.answer(
      question.position,
      question.chosen,
      question.flagged,
      question.kind === "numeric" ? (question.number ?? null) : undefined,
      clock.seconds,
    );
  }, []);

  useEffect(() => {
    let live = true;
    // Loaded here: it brings the validation library with it (T-171).
    const load = import("@/lib/attempt-client").then(
      async ({ createAttemptClient }) => {
        const next = createAttemptClient({ seqFloor: () => Date.now() });
        await next.resume(id);
        next.restore(readUnsent(browserStore(), id));
        return next;
      },
    );
    load.then(
      (next) => {
        if (!live) return;
        client.current = next;
        show();
      },
      (error: unknown) => {
        if (live) setFailed(codeOf(error));
      },
    );
    // The client is kept: leaving the page still sends what waits.
    return () => {
      live = false;
    };
  }, [id, round, show]);

  const save = useCallback(async () => {
    const current = client.current;
    if (current?.view?.status !== "in_progress" || !current.unsaved) return;
    try {
      // False means the attempt ended on the server: fetch the result.
      if (!(await current.flush())) await current.refresh();
      setSaveFailed(null);
    } catch (error) {
      setSaveFailed(codeOf(error));
    }
    show();
  }, [show]);

  const submit = useCallback(async () => {
    const current = client.current;
    if (!current || busy.current) return;
    recordTime();
    busy.current = true;
    setSending(true);
    try {
      await current.submit();
      setSaveFailed(null);
      setAsking(false);
    } catch (error) {
      setSaveFailed(codeOf(error));
    }
    busy.current = false;
    setSending(false);
    show();
  }, [recordTime, show]);

  const open = screen?.view.status === "in_progress";

  // Switch the active-question clock when Previous/Next or the palette changes.
  // The previous question is flushed before the next one starts accumulating.
  useEffect(() => {
    if (!open || !screen?.view.timingTracked) {
      activeTime.current = {
        position: null,
        seconds: 0,
        startedAt: null,
        visible: document.visibilityState === "visible",
      };
      return;
    }
    const question = screen?.questions[at];
    if (!question || activeTime.current.position === question.position) return;
    recordTime();
    const latest = client.current?.questions.find(
      (item) => item.position === question.position,
    );
    const visible = document.visibilityState === "visible";
    activeTime.current = {
      position: question.position,
      seconds: latest?.secondsSpent ?? question.secondsSpent ?? 0,
      startedAt: visible ? Date.now() : null,
      visible,
    };
    show();
    void save();
  }, [
    at,
    open,
    recordTime,
    save,
    screen?.questions,
    screen?.view.timingTracked,
    show,
  ]);

  // The clock, a save every few seconds, and the bell.
  useEffect(() => {
    if (!open) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      recordTime();
      show();
      if (client.current?.secondsLeft() === 0) {
        if (ticks % 5 === 1) void submit();
      } else if (ticks % 3 === 0) {
        void save();
      }
    }, 1000);
    const hidden = () => {
      if (document.visibilityState === "hidden") {
        recordTime(Date.now(), true);
        activeTime.current.visible = false;
        activeTime.current.startedAt = null;
        show();
        void save();
      } else {
        activeTime.current.visible = true;
        activeTime.current.startedAt = Date.now();
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      recordTime();
      show();
      if (client.current?.unsaved) event.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    window.addEventListener("online", save);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      window.removeEventListener("online", save);
      // Leaving by a link inside the site: send what waits.
      recordTime();
      show();
      void save();
    };
  }, [open, recordTime, save, submit, show]);

  if (failed) {
    return (
      <>
        <h1>Your test</h1>
        <Problem
          code={failed}
          onRetry={() => {
            setFailed(null);
            setRound((n) => n + 1);
          }}
        />
      </>
    );
  }
  if (!screen) {
    return (
      <>
        <h1>Your test</h1>
        <p role="status">Loading your test…</p>
      </>
    );
  }
  const { view, questions, unsaved, left } = screen;
  if (view.status !== "in_progress") {
    return (
      <>
        <h1>{view.title}</h1>
        <AttemptReview view={view} />
      </>
    );
  }

  const q = questions[Math.min(at, questions.length - 1)];
  if (!q) return <h1>This test has nothing in it.</h1>;
  const answered = (item: AttemptQuestion) =>
    item.kind === "numeric" ? item.number != null : item.chosen != null;
  const done = questions.filter(answered).length;

  function set(
    chosen: number | null,
    flagged: boolean,
    number?: number | null,
  ) {
    client.current?.answer(q.position, chosen, flagged, number);
    show();
  }

  return (
    <>
      <h1>{view.title}</h1>
      <div className="xm-row">
        <span className="xm-clock" role="timer" aria-label="Time left">
          {formatClock(left)}
        </span>
        <span>
          {done} of {questions.length} answered
        </span>
        <span role="status">
          {saveFailed
            ? "Not saved yet. Keep this page open."
            : unsaved
              ? "Saving…"
              : "Saved"}
        </span>
      </div>
      {saveFailed ? <Problem code={saveFailed} onRetry={save} /> : null}

      {/* Previous and Next change the question in place: say which one. */}
      <p className="sr-only" role="status">
        Question {at + 1} of {questions.length}
      </p>
      <fieldset key={q.position}>
        <legend className="xm-stem">
          {at + 1}. {q.stem}
        </legend>
        <p>{q.section}</p>
        {q.kind === "numeric" ? (
          <p>
            <input
              className="xm-number"
              inputMode="decimal"
              aria-label={q.unit ? `Your answer in ${q.unit}` : "Your answer"}
              value={typed[q.position] ?? q.number ?? ""}
              onChange={(event) => {
                const text = event.target.value;
                setTyped((all) => ({ ...all, [q.position]: text }));
                const value = parseTyped(text);
                // What is not a number must not leave an earlier part of it
                // saved: "45x" is no answer, not 45.
                set(null, q.flagged, value ?? null);
              }}
            />{" "}
            {q.unit}
            {parseTyped(typed[q.position] ?? "") === undefined ? (
              <span role="alert"> Not a number yet, so not saved.</span>
            ) : null}
          </p>
        ) : (
          q.options.map((option, i) => (
            <label className="xm-option" key={i}>
              <input
                type="radio"
                name={`q${q.position}`}
                checked={q.chosen === i}
                onChange={() => set(i, q.flagged)}
              />
              <span>
                {LETTERS[i]}. {option}
              </span>
            </label>
          ))
        )}
      </fieldset>

      <div className="xm-row">
        <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)}>
          Previous
        </button>
        <button
          type="button"
          disabled={at >= questions.length - 1}
          onClick={() => setAt(at + 1)}
        >
          Next
        </button>
        <button
          type="button"
          aria-pressed={q.flagged}
          onClick={() =>
            set(
              q.chosen,
              !q.flagged,
              q.kind === "numeric" ? (q.number ?? null) : undefined,
            )
          }
        >
          {q.flagged ? "Marked for later" : "Mark for later"}
        </button>
        <button
          type="button"
          disabled={!answered(q)}
          onClick={() => {
            setTyped((all) => ({ ...all, [q.position]: "" }));
            set(null, q.flagged, q.kind === "numeric" ? null : undefined);
          }}
        >
          Clear answer
        </button>
      </div>

      <nav
        className="xm-row xm-palette"
        aria-label="All questions"
        {...rovingGroup}
      >
        {questions.map((item, i) => (
          <button
            type="button"
            key={item.position}
            data-answered={answered(item)}
            data-flagged={item.flagged}
            aria-current={i === at ? "step" : undefined}
            tabIndex={i === at ? 0 : -1}
            aria-label={`Question ${i + 1}, ${answered(item) ? "answered" : "not answered"}${item.flagged ? ", marked for later" : ""}`}
            onClick={() => setAt(i)}
          >
            {i + 1}
          </button>
        ))}
      </nav>

      <div className="xm-row">
        {asking ? (
          <>
            <span role="status">
              Submit now? {questions.length - done} not answered.
            </span>
            <button type="button" disabled={sending} onClick={submit}>
              {sending ? "Submitting…" : "Yes, submit"}
            </button>
            <button type="button" onClick={() => setAsking(false)}>
              Keep working
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setAsking(true)}>
            Submit test
          </button>
        )}
      </div>
    </>
  );
}
