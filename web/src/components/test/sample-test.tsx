"use client";

import Link from "next/link";
import {
  type ComponentType,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type Attempt,
  clearAttempt,
  parseAttempt,
  readAttemptRaw,
  saveAttempt,
} from "@/lib/attempt";

// Everything a submitted sheet needs is imported here, not on demand: the
// offline worker only keeps what the page names, and a mock sat without a
// signal must still be marked and saved (tools/offline-checks.mjs).
import { categoryResults, saveSheet, weakestCategory } from "@/lib/desk";
import { mockFormat, totalQuestions } from "@/lib/exam-settings";
import { isHeldMarkKey } from "@/lib/held-key";
import { gradeSheet } from "@/lib/home-demo";
import { saveAnswers } from "@/lib/mistake-notebook";
import { readPlay, reducedMotion, watchMotion, watchPlay } from "@/lib/motion";
import { omrLayout, rowsFor } from "@/lib/omr-sheet";
import {
  formatClock,
  paletteState,
  PER_PAGE,
  SAMPLE_PAPER_ID,
  samplePaper,
  sheetAnswers,
  sectionOfCategory,
} from "@/lib/sample-test";
import { rovingGroup, stopIndex } from "@/lib/roving";
import { markPlan } from "@/lib/sheet-effects";
import { playSound } from "@/lib/sound";
import { nextSeed } from "@/lib/scribble";
import { hasWork, pressSwitch } from "@/lib/view-switch";
import {
  defaultSettings,
  readSettings,
  saveSetting,
  watchSettings,
} from "@/lib/test-settings";
import { Scribble } from "../look/scribble";
import { SiteChrome } from "../look/site-chrome";
import { SoundToggle } from "../look/sound-toggle";
import { TestSiteChrome } from "../look/test-site-chrome";
import { CandidateCard } from "./candidate-card";
import { OmrSheet } from "./omr-sheet";
import { ScanStrip } from "./scan-strip";
import { TestSettingsMenu } from "./test-settings-menu";
import "./sample-test.css";
import "./paper-pages.css";

// AI-draft demo questions (D-018): a preview of the screen, not the real test (T-021).
// The paper plane, the flying pencil and the maths renderer are extras, loaded
// only when wanted: without them every question still works.
const questions = samplePaper;
const layout = omrLayout(mockFormat);
const rows = rowsFor(
  layout,
  questions.map((item) => sectionOfCategory(item.category)),
);
const questionAt = new Map(rows.map((row, i) => [row, i]));
const order = [...rows].sort((a, b) => a - b);
const ranks = rows.map((row) => order.indexOf(row));
const keys = questions.map((item) => item.answer);
const plan = markPlan(questions.length);
// Same pace as the mock format record.
const SECONDS = Math.round(
  (questions.length * mockFormat.durationMinutes * 60) /
    totalQuestions(mockFormat),
);

const blankSheet = () => ({
  answers: questions.map((): number | null => null),
  flags: questions.map(() => false),
  seen: questions.map((_, i) => i === 0),
});

// The letter circle of an option on the question paper: where the pencil goes
// when an answer comes from the keyboard.
const optionBadge = (question: number, option: number) =>
  document.querySelectorAll<HTMLElement>(`#p-${question} .ex-options i`)[
    option
  ] ?? null;

const never = () => () => {};
const noAttempt = () => null;

// The sample test. /sample/resume carries on with the unfinished attempt (T-135).
export function SampleTest({ resume = false }: { resume?: boolean }) {
  // Resuming waits for the browser (undefined until then): the server cannot
  // see its storage.
  const raw = useSyncExternalStore<string | null | undefined>(
    never,
    resume ? readAttemptRaw : noAttempt,
    () => (resume ? undefined : null),
  );
  if (raw === undefined) return <main className="ex" />;
  const attempt = parseAttempt(raw, SAMPLE_PAPER_ID, questions.length);
  return <TestScreen attempt={attempt} />;
}

function TestScreen({ attempt }: { attempt: Attempt | null }) {
  const [index, setIndex] = useState(attempt?.index ?? 0);
  const [sheet, setSheet] = useState(() =>
    attempt
      ? {
          answers: attempt.answers,
          flags: attempt.flags,
          seen: attempt.seen,
        }
      : blankSheet(),
  );
  const [left, setLeft] = useState(attempt?.left ?? SECONDS);
  const [submitted, setSubmitted] = useState(false);
  const [sure, setSure] = useState(false);
  const [exam, setExam] = useState(attempt?.exam ?? false);
  // The seed of each question's graphite scribble; a new one for every fill,
  // so a bubble is never filled the same way twice (T-126, D-039).
  const [seeds, setSeeds] = useState<number[]>(() =>
    questions.map((_, i) => i * 13 + 7),
  );
  const [switching, setSwitching] = useState(false);
  // The question last ticked on the question paper: its OMR row blinks and a
  // line under it points to the sheet (D-049).
  const [paperTick, setPaperTick] = useState<number | null>(null);
  // The switches of the test screen, remembered in this browser (T-125, D-039).
  const settings = useSyncExternalStore(
    watchSettings,
    readSettings,
    () => defaultSettings,
  );
  const { pen } = settings;
  // The show also runs on devices that ask for less motion, unless the visitor
  // switches it off (D-028).
  const calm = useSyncExternalStore(watchMotion, reducedMotion, () => false);
  const play = useSyncExternalStore(watchPlay, readPlay, () => true);
  const quiet = calm && !play;
  // Where the flying pencil is while it writes.
  const [pencil, setPencil] = useState<{
    x: number;
    y: number;
    stroke: number;
  } | null>(null);
  const done = submitted || left === 0;
  const blanks = sheet.answers.filter((a) => a === null).length;
  const [PaperPlaneView, setPaperPlaneView] = useState<ComponentType<{
    still: boolean;
  }> | null>(null);
  const [PencilView, setPencilView] = useState<ComponentType | null>(null);
  const [MathTextView, setMathTextView] = useState<ComponentType<{
    text: string;
  }> | null>(null);

  useEffect(() => {
    if (MathTextView) return;
    let active = true;
    void import("@/components/content/math-text").then(({ MathText }) => {
      if (active) setMathTextView(() => MathText);
    });
    return () => {
      active = false;
    };
  }, [MathTextView]);

  useEffect(() => {
    if (!settings.plane || exam || PaperPlaneView) return;
    let active = true;
    void import("../home/paper-plane").then(({ PaperPlane }) => {
      if (active) setPaperPlaneView(() => PaperPlane);
    });
    return () => {
      active = false;
    };
  }, [settings.plane, exam, PaperPlaneView]);

  useEffect(() => {
    if (!settings.pencil || exam || quiet || PencilView) return;
    let active = true;
    void import("../look/tools").then(({ Pencil }) => {
      if (active) setPencilView(() => Pencil);
    });
    return () => {
      active = false;
    };
  }, [settings.pencil, exam, quiet, PencilView]);

  // Every submitted sheet lands on the desk, once per attempt. Not one that
  // nobody filled while the clock ran out on an open tab: that is not practice.
  const saved = useRef(false);
  useEffect(() => {
    const answered = sheet.answers.filter((a) => a !== null).length;
    if (!done || saved.current || (!submitted && answered === 0)) return;
    saved.current = true;
    const { score, total } = gradeSheet(questions, sheet.answers);
    const weakest = weakestCategory(questions, sheet.answers);
    saveSheet({
      at: Date.now(),
      score,
      total,
      weakest,
      answered,
      parts: categoryResults(questions, sheet.answers),
    });
    // Wrong and blank answers come back for review later (T-072).
    saveAnswers(sheetAnswers(questions, sheet.answers), Date.now());
  }, [done, submitted, sheet.answers]);

  // An unfinished attempt is kept for the desk (T-135). A screen only writes or
  // clears it once it owns it, so opening a new test keeps the old attempt until
  // the new one has an answer or a mark.
  const mine = useRef(attempt !== null);
  const touched = blanks < questions.length || sheet.flags.includes(true);
  useEffect(() => {
    if (touched && !done) mine.current = true;
    if (!mine.current) return;
    if (done) clearAttempt();
    else saveAttempt({ paper: SAMPLE_PAPER_ID, left, index, exam, ...sheet });
  }, [touched, done, left, index, exam, sheet]);

  // The pencil lifts a moment after its last stroke.
  useEffect(() => {
    if (!pencil) return;
    const id = window.setTimeout(() => setPencil(null), 1200);
    return () => window.clearTimeout(id);
  }, [pencil]);

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [done]);

  const go = (to: number) => {
    if (to < 0 || to >= questions.length) return;
    setIndex(to);
    setSheet((s) => ({ ...s, seen: s.seen.map((v, i) => v || i === to) }));
    document
      .getElementById(`p-${to}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const choose = (
    option: number,
    question = index,
    bubble: HTMLElement | null = null,
  ) => {
    if (!exam && sheet.answers[question] !== option) {
      // With the pencil on, it flies to the bubble first and the strokes
      // follow (D-039).
      const target =
        bubble ?? (question === index ? optionBadge(index, option) : null);
      if (settings.pencil && !quiet && target) {
        const box = target.getBoundingClientRect();
        setPencil((current) => ({
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
          stroke: (current?.stroke ?? 0) + 1,
        }));
        window.setTimeout(() => playSound("pencil"), 200);
      } else {
        playSound("pencil");
      }
    }
    if (sheet.answers[question] !== option) {
      setSeeds((all) =>
        all.map((seed, i) => (i === question ? nextSeed(seed) : seed)),
      );
    }
    setSheet((s) => ({
      ...s,
      answers: s.answers.map((a, i) =>
        i !== question ? a : a === option ? null : option,
      ),
    }));
  };
  const flag = (question = index) =>
    setSheet((s) => ({
      ...s,
      flags: s.flags.map((f, i) => (i === question ? !f : f)),
    }));

  useEffect(() => {
    if (done) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Typing a name or a number is not answering.
      if (
        event.target instanceof Element &&
        event.target.closest("input, select, textarea")
      )
        return;
      const key = event.key.toLowerCase();
      if (isHeldMarkKey(key, event.repeat)) return;
      const option = Math.max("abcd".indexOf(key), "1234".indexOf(key));
      // On the paper pages the current question may be scrolled away: bring it
      // back, so a key never changes a question that cannot be seen.
      if ((key.length === 1 && option >= 0) || key === "m")
        document
          .getElementById(`p-${index}`)
          ?.scrollIntoView({ block: "nearest", behavior: "instant" });
      if (key.length === 1 && option >= 0) choose(option);
      else if (key === "arrowright") go(index + 1);
      else if (key === "arrowleft") go(index - 1);
      else if (key === "m") flag();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const restart = () => {
    setIndex(0);
    setSheet(blankSheet());
    setLeft(SECONDS);
    setSubmitted(false);
    setSure(false);
    setSwitching(false);
    setPaperTick(null);
    saved.current = false;
    if (mine.current) clearAttempt();
    mine.current = false;
    setPencil(null);
  };

  // Switching views starts a new attempt (D-040).
  const toggleView = () => {
    const step = pressSwitch(
      { exam, asking: switching },
      hasWork(sheet.answers, sheet.flags),
    );
    if (step.kind === "ask") return setSwitching(true);
    setExam(step.next.exam);
    restart();
  };

  if (done) {
    const result = gradeSheet(questions, sheet.answers);
    return (
      <>
        <SiteChrome current="sample" />
        <main
          className="ex"
          data-view={exam ? "exam" : "sheet"}
          data-quiet={quiet}
        >
          {!exam && (
            <>
              <section className="ex-result">
                <div className="ex-scored">
                  <div>
                    <h1>Your checked sheet</h1>
                    <p>
                      {left === 0 ? "Time is up. " : ""}A red ring marks the
                      right answer on every question.
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={pen}
                        onChange={(event) =>
                          saveSetting("pen", event.target.checked)
                        }
                      />{" "}
                      Red pen check
                    </label>
                  </div>
                </div>
              </section>
              <ScanStrip
                key={String(pen)}
                questions={questions}
                answers={sheet.answers}
                pen={pen}
                quiet={quiet}
              />
            </>
          )}
          <section className={exam ? "ex-result" : "ex-after"}>
            {exam && <h1>{`Score: ${result.score} / ${result.total}`}</h1>}
            <ol className="ex-review">
              {questions.map((item, i) => {
                const a = sheet.answers[i];
                return (
                  <li
                    id={`q-${i}`}
                    key={item.prompt}
                    data-ok={a === item.answer}
                  >
                    <strong>{item.prompt}</strong>
                    <span>
                      {a === null
                        ? "Left blank"
                        : `You chose ${item.options[a]}`}
                      {` · Answer: ${item.options[item.answer]}`}
                    </span>
                    <em>{item.note}</em>
                  </li>
                );
              })}
            </ol>
            {result.score < result.total && (
              <p>
                The questions you missed or left blank go to the{" "}
                <Link href="/dashboard">mistake notebook on your desk</Link>,
                which asks them again from tomorrow.
              </p>
            )}
            <button type="button" className="ex-again" onClick={restart}>
              Try again
            </button>{" "}
            <button type="button" onClick={() => window.print()}>
              Print
            </button>{" "}
            <Link href="/dashboard">Your desk</Link> <Link href="/">Home</Link>
          </section>
        </main>
      </>
    );
  }

  const q = questions[index];
  return (
    <>
      <TestSiteChrome current="sample">
        <span>Sample test · demo questions</span>
        <button type="button" onClick={toggleView}>
          {switching
            ? "Clear answers and switch?"
            : exam
              ? "3D paper view"
              : "Exam view (plain)"}
        </button>
        {switching && (
          <button type="button" onClick={() => setSwitching(false)}>
            Keep this attempt
          </button>
        )}
        {!exam && (
          <TestSettingsMenu settings={settings} calm={calm} play={play} />
        )}
        <SoundToggle />
        <b role="timer" data-low={left <= 60}>
          {formatClock(left)}
        </b>
      </TestSiteChrome>
      <main
        className="ex"
        data-view={exam ? "exam" : "sheet"}
        data-quiet={quiet}
        data-pencil={settings.pencil && !quiet ? "on" : "off"}
      >
        {exam ? (
          <section>
            <p className="ex-meta">{`${exam ? "" : `Sheet row ${rows[index] + 1} · `}Question ${index + 1} of ${questions.length} · ${q.category}`}</p>
            <h1>
              {MathTextView ? (
                <MathTextView text={q.prompt} />
              ) : (
                <span className="whitespace-pre-wrap">{q.prompt}</span>
              )}
            </h1>
            <div
              className="ex-options"
              role="group"
              aria-label="Answers"
              {...rovingGroup}
            >
              {q.options.map((text, i) => (
                <button
                  type="button"
                  key={text}
                  tabIndex={stopIndex(i, sheet.answers[index])}
                  aria-pressed={sheet.answers[index] === i}
                  onClick={(event) =>
                    choose(i, index, event.currentTarget.querySelector("i"))
                  }
                >
                  <i>{"ABCD"[i]}</i>
                  {MathTextView ? (
                    <MathTextView text={text} />
                  ) : (
                    <span className="whitespace-pre-wrap">{text}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="ex-actions">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => go(index - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                aria-pressed={sheet.flags[index]}
                onClick={() => flag()}
              >
                Mark for review
              </button>
              <button
                type="button"
                disabled={index === questions.length - 1}
                onClick={() => go(index + 1)}
              >
                Next
              </button>
            </div>
          </section>
        ) : (
          <section className="ex-pages">
            <h1 className="sr-only">Sample test question paper</h1>
            <a href="#ex-answers" className="sr-only focus:not-sr-only">
              Skip to the answer sheet
            </a>
            <CandidateCard
              total={questions.length}
              minutes={Math.round(SECONDS / 60)}
            />
            {Array.from(
              { length: Math.ceil(questions.length / PER_PAGE) },
              (_, page) => (
                <div className="ex-page" key={page}>
                  <p className="ex-meta">{`Sample test · page ${page + 1} of ${Math.ceil(questions.length / PER_PAGE)}`}</p>
                  {questions
                    .slice(page * PER_PAGE, (page + 1) * PER_PAGE)
                    .map((item, n) => {
                      const i = page * PER_PAGE + n;
                      return (
                        <div
                          className="ex-q"
                          id={`p-${i}`}
                          key={item.prompt}
                          data-current={i === index}
                        >
                          <p className="ex-meta">{`Question ${i + 1} of ${questions.length} · ${item.category}`}</p>
                          <h2>
                            {MathTextView ? (
                              <MathTextView text={item.prompt} />
                            ) : (
                              <span className="whitespace-pre-wrap">
                                {item.prompt}
                              </span>
                            )}
                          </h2>
                          <div
                            className="ex-options"
                            role="group"
                            aria-label="Answers"
                            {...rovingGroup}
                          >
                            {item.options.map((text, o) => (
                              <button
                                type="button"
                                key={text}
                                tabIndex={stopIndex(o, sheet.answers[i])}
                                aria-pressed={sheet.answers[i] === o}
                                onClick={(event) => {
                                  setPaperTick(
                                    sheet.answers[i] === o ? null : i,
                                  );
                                  // Measure the clicked option before go()
                                  // scrolls the paper to it on narrow screens.
                                  choose(
                                    o,
                                    i,
                                    event.currentTarget.querySelector("i"),
                                  );
                                  go(i);
                                }}
                              >
                                <i>
                                  {"ABCD"[o]}
                                  {sheet.answers[i] === o && (
                                    <Scribble key={seeds[i]} seed={seeds[i]} />
                                  )}
                                </i>
                                {MathTextView ? (
                                  <MathTextView text={text} />
                                ) : (
                                  <span className="whitespace-pre-wrap">
                                    {text}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            aria-pressed={sheet.flags[i]}
                            onClick={() => flag(i)}
                          >
                            Mark for review
                          </button>
                          {paperTick === i && (
                            <span className="ex-nudge" role="status">
                              Filled on your OMR sheet too. Try ticking there,
                              as on a paper exam.
                            </span>
                          )}
                        </div>
                      );
                    })}
                </div>
              ),
            )}
          </section>
        )}
        <aside id="ex-answers" tabIndex={-1}>
          {!exam && (
            <p className="ex-sheethead">
              <b>OMR answer sheet</b>
              <span>{`${questions.length - blanks} of ${questions.length} filled`}</span>
              <small>Tick here, as on a paper exam.</small>
            </p>
          )}
          {exam ? (
            <div className="ex-palette">
              {questions.map((item, i) => (
                <button
                  type="button"
                  key={item.prompt}
                  data-state={paletteState(
                    sheet.seen[i],
                    sheet.answers[i],
                    sheet.flags[i],
                  )}
                  aria-current={i === index}
                  onClick={() => go(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          ) : (
            <OmrSheet
              layout={layout}
              questionAt={questionAt}
              ranks={ranks}
              plan={plan}
              answers={sheet.answers}
              seeds={seeds}
              flags={sheet.flags}
              seen={sheet.seen}
              keys={keys}
              current={index}
              flash={paperTick}
              open
              marked={false}
              showKeys={false}
              onJump={go}
              onPick={(question, option, bubble) => {
                setPaperTick(null);
                // Capture the tapped bubble's viewport position before go()
                // scrolls back to its question on narrow screens.
                choose(option, question, bubble);
                go(question);
              }}
            />
          )}
          <button
            type="button"
            className="ex-submit"
            onClick={() =>
              blanks > 0 && !sure ? setSure(true) : setSubmitted(true)
            }
          >
            {sure && blanks > 0 ? `${blanks} blank. Submit anyway?` : "Submit"}
          </button>
          <p className="ex-meta">
            {exam
              ? "Filled: answered. Orange ring: marked."
              : "Yellow row: current. Orange box: marked. A row number jumps to its question."}
          </p>
          <p className="ex-meta">Keys: A to D, arrows, M to mark.</p>
        </aside>
        <div className="ex-float">
          {settings.plane && !exam && PaperPlaneView && (
            <PaperPlaneView still={quiet} />
          )}
          {settings.pencil && !exam && !quiet && PencilView && (
            <span
              className={pencil ? "ex-pencil writing" : "ex-pencil"}
              style={pencil ? { left: pencil.x, top: pencil.y } : undefined}
              aria-hidden="true"
            >
              <span className="jiggle" key={pencil?.stroke ?? "rest"}>
                <PencilView />
              </span>
            </span>
          )}
        </div>
      </main>
    </>
  );
}
