"use client";

import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  defaultCandidate,
  readCandidate,
  watchCandidate,
} from "@/lib/candidate";
import { gradeSheet, type DemoQuestion } from "@/lib/home-demo";
import { scrollBehavior } from "@/lib/motion";
import { PER_PAGE } from "@/lib/sample-test";
import {
  drawDelay,
  penFrames,
  showPlan,
  TIMING,
  type Plan,
} from "@/lib/sheet-effects";
import { playSound } from "@/lib/sound";
import {
  homeShot,
  type Key,
  markKeys,
  type Point,
  reach,
  restShot,
  scanKeys,
  shotTransform,
  type Size,
  sweepTime,
} from "@/lib/strip-camera";
import { placeIn, RedPen } from "../look/tools";
import "./scan-strip.css";

// The scan show of the test page (T-143 P5e). The test pages join into one long
// sheet. The camera takes the home page's angle and zoom and goes down it with
// the laser, then again with the red pen, which shows the right answer before
// each tick or cross. The home page keeps its own show in components/home.

type Phase =
  | "apart"
  | "joining"
  | "lifting"
  | "scanning"
  | "rewinding"
  | "marking"
  | "stamping"
  | "done";

// Measured once, while the strip still lies flat.
type Stage = { origin: Point; strip: Size; view: Size };

const LETTERS = ["A", "B", "C", "D"] as const;
// The pages wait a moment, then slide together.
const WAIT = 60;
const JOIN = 520;
// The camera goes back up between the laser and the pen, and for the stamp.
const REWIND = 700;
const EASE = "cubic-bezier(0.3, 0.7, 0.2, 1)";
// The base pace. A long sheet gets a faster pen and a shorter laser pass so the
// whole show ends inside SHOW_BUDGET (D-033, T-119); a short one keeps this.
const PACE: Plan = { slot: TIMING.slot, draw: TIMING.draw };
const WHO = [
  ["Name", "name"],
  ["Roll no.", "roll"],
  ["Programme", "programme"],
  ["Centre", "centre"],
] as const;

// Each question of the strip and how much its answer note still has to grow.
function questionsIn(strip: HTMLElement) {
  return [...strip.querySelectorAll<HTMLElement>(".ex-sq")].map((item) => {
    const note = item.querySelector<HTMLElement>(".ex-clip");
    return { item, more: note ? note.scrollHeight - note.offsetHeight : 0 };
  });
}

function classes(...names: (string | false)[]): string {
  return names.filter(Boolean).join(" ");
}

export function ScanStrip({
  questions,
  answers,
  pen,
  quiet,
}: {
  questions: readonly DemoQuestion[];
  answers: readonly (number | null)[];
  pen: boolean;
  quiet: boolean;
}) {
  const result = gradeSheet(questions, answers);
  const candidate = useSyncExternalStore(
    watchCandidate,
    readCandidate,
    () => defaultCandidate,
  );
  const [phase, setPhase] = useState<Phase>(quiet ? "done" : "apart");
  const [sweep, setSweep] = useState(0);
  // Right answers the pen has reached, for the live score.
  const [count, setCount] = useState(0);
  // The pen pace of this show, worked out once the strip is measured.
  const [pace, setPace] = useState<Plan>(PACE);
  const stripRef = useRef<HTMLElement>(null);
  const penRef = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const camera = useRef<Animation | null>(null);
  const timers = useRef<number[]>([]);

  const running = phase !== "done";
  const show = running && phase !== "apart" && phase !== "joining";
  const marked =
    phase === "marking" || phase === "stamping" || phase === "done";
  const stamped = phase === "stamping" || phase === "done";

  const clear = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms));
  }, []);

  // Glides the camera through the stops and stays on the last one.
  const move = useCallback(
    (keys: readonly Key[], ms: number, easing = "linear") => {
      const strip = stripRef.current;
      const set = stage.current;
      if (!strip || !set) return;
      const next = strip.animate(
        keys.map(({ offset, focus }) => ({
          offset,
          transform: shotTransform(
            homeShot(focus, set.strip.width, set.view),
            set.origin,
          ),
        })),
        { duration: ms, easing, fill: "forwards" },
      );
      camera.current?.cancel();
      camera.current = next;
    },
    [],
  );

  // The end of the show, or a skip: flat again, with every mark and the stamp in
  // place, and the top of the strip back on screen.
  const finish = useCallback(() => {
    clear();
    setPhase("done");
    const strip = stripRef.current;
    const flying = camera.current;
    if (strip && flying) {
      strip.animate(
        [
          { transform: getComputedStyle(strip).transform },
          { transform: "none" },
        ],
        { duration: TIMING.lift, easing: EASE },
      );
      flying.cancel();
      camera.current = null;
    }
    later(650, () => window.scrollTo({ top: 0, behavior: scrollBehavior() }));
  }, [clear, later]);

  // Submit and Skip both leave the page when the sheet is checked. Without this
  // the keyboard and screen readers are dropped back at the start of the page.
  useEffect(() => {
    if (phase !== "done") return;
    const active = document.activeElement;
    if (!active || active === document.body)
      stripRef.current?.focus({ preventScroll: true });
  }, [phase]);

  // The show. With the red pen off, the marks appear together after the scan
  // and the stamp lands right behind them (D-039).
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (quiet) {
      playSound("stamp");
      return;
    }
    const strip = stripRef.current;
    if (!strip) return;
    later(WAIT, () => setPhase("joining"));
    later(WAIT + JOIN, () => {
      const box = strip.getBoundingClientRect();
      const set: Stage = {
        origin: { x: box.left + box.width / 2, y: box.top },
        strip: { width: strip.offsetWidth, height: strip.offsetHeight },
        view: { width: window.innerWidth, height: window.innerHeight },
      };
      stage.current = set;
      const { top, bottom } = reach(set.strip, set.view);
      // The notes open one by one under the pen, so the stops are worked out
      // on the sheet as it will be by then.
      const { scale } = homeShot(0, set.strip.width, set.view);
      const lead = 12 + (set.view.height * 0.25) / scale;
      let grown = 0;
      const centres = questionsIn(strip).map(({ item, more }) => {
        const y = placeIn(item, strip).y + grown;
        grown += more;
        // the middle of the question, but never so far down a tall one that
        // the pen, at its top, leaves the screen
        return y + Math.min((item.offsetHeight + more) / 2, lead);
      });
      const full = {
        width: set.strip.width,
        height: set.strip.height + grown,
      };
      const shown = showPlan(
        centres.length,
        sweepTime(set.strip.height),
        pen,
        WAIT + JOIN + TIMING.lift + 2 * REWIND + TIMING.stamp,
      );
      const plan = shown.plan;
      setPace(plan);
      const ink = pen ? centres.length * plan.slot + 200 : 200;
      const stops = pen
        ? markKeys(centres, plan, ink, full, set.view)
        : [
            { offset: 0, focus: top },
            { offset: 1, focus: top },
          ];
      const first = stops[0].focus;
      const last = stops[stops.length - 1].focus;
      const scan = shown.scan;
      const rewinding = TIMING.lift + scan;
      const marking = rewinding + REWIND;
      const stamping = marking + ink;

      setPhase("lifting");
      camera.current = strip.animate(
        [
          { transform: shotTransform(restShot(set.origin), set.origin) },
          {
            transform: shotTransform(
              homeShot(top, set.strip.width, set.view),
              set.origin,
            ),
          },
        ],
        { duration: TIMING.lift, easing: EASE, fill: "forwards" },
      );
      later(TIMING.lift, () => {
        setSweep(scan);
        setPhase("scanning");
        playSound("scan");
        move(scanKeys(set.strip, set.view), scan);
      });
      later(rewinding, () => {
        setPhase("rewinding");
        move(
          [
            { offset: 0, focus: bottom },
            { offset: 1, focus: first },
          ],
          REWIND,
          EASE,
        );
      });
      later(marking, () => {
        setPhase("marking");
        move(stops, ink);
      });
      questions.forEach((item, i) => {
        if (pen) later(marking + drawDelay(i, plan), () => playSound("mark"));
        if (answers[i] !== item.answer) return;
        const inked = pen ? drawDelay(i, plan) + plan.draw : 0;
        later(marking + inked, () => setCount((n) => n + 1));
      });
      later(stamping, () => {
        setPhase("stamping");
        move(
          [
            { offset: 0, focus: last },
            { offset: 1, focus: top },
          ],
          REWIND,
          EASE,
        );
      });
      later(stamping + REWIND, () => playSound("stamp"));
      later(stamping + REWIND + TIMING.stamp, finish);
    });
    return () => {
      clear();
      camera.current?.cancel();
      camera.current = null;
    };
  }, [quiet, pen, answers, questions, later, move, finish, clear]);

  // The page holds still while the camera works, and Esc ends the show.
  useEffect(() => {
    if (!running) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") finish();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [running, finish]);

  // The red pen goes from question to question and draws each tick or cross.
  useEffect(() => {
    const strip = stripRef.current;
    const tool = penRef.current;
    if (phase !== "marking" || !pen || !strip || !tool) return;
    let grown = 0;
    const marks = questionsIn(strip).map(({ item, more }, i) => {
      const at = placeIn(item, strip);
      const mark = {
        x: at.x + item.offsetWidth - 44,
        y: at.y + 12 + grown,
        right: answers[i] === questions[i].answer,
      };
      grown += more;
      return mark;
    });
    const { frames, duration } = penFrames(marks, strip.offsetWidth + 40, pace);
    const animation = tool.animate(
      frames.map((frame) => ({
        transform: `translate3d(${frame.x}px, ${frame.y}px, 4px)`,
        offset: frame.offset,
      })),
      { duration, fill: "forwards" },
    );
    return () => animation.cancel();
  }, [phase, pen, answers, questions, pace]);

  const leaves = Array.from(
    { length: Math.ceil(questions.length / PER_PAGE) },
    (_, page) =>
      questions
        .slice(page * PER_PAGE, (page + 1) * PER_PAGE)
        .map((item, n) => ({ item, i: page * PER_PAGE + n })),
  );

  return (
    <>
      <section
        ref={stripRef}
        className={classes(
          "ex-strip",
          phase !== "apart" && "joined",
          show && "lifted",
          stamped && "stamped",
          phase === "done" && "done",
          quiet && "still",
        )}
        data-phase={phase}
        tabIndex={-1}
        aria-label="Your sample test, checked"
        onClick={show ? finish : undefined}
      >
        {leaves.map((rows, page) => (
          <div
            className="ex-leaf"
            key={page}
            data-first={page === 0}
            data-last={page === leaves.length - 1}
          >
            {page === 0 ? (
              <>
                <div className="ex-sh">
                  Sample test
                  <small>demo questions</small>
                </div>
                <dl className="ex-who">
                  {WHO.map(([label, key]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>{candidate[key]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
            {rows.map(({ item, i }) => {
              const picked = answers[i];
              const right = picked === item.answer;
              return (
                <div
                  key={item.prompt}
                  className={classes(
                    "ex-sq",
                    marked && (right ? "good" : "bad"),
                  )}
                  style={
                    {
                      "--a": `${pen ? i * pace.slot : 0}ms`,
                      "--d": `${pen ? drawDelay(i, pace) : 0}ms`,
                      "--draw": `${pen ? pace.draw : 10}ms`,
                    } as CSSProperties
                  }
                >
                  <p className="ex-meta">{`Question ${i + 1} of ${questions.length} · ${item.category}`}</p>
                  <h2>{item.prompt}</h2>
                  <div className="ex-sopts">
                    {item.options.map((text, o) => (
                      <span
                        key={text}
                        className={classes(
                          "ex-sopt",
                          marked && o === item.answer && "is-answer",
                        )}
                        data-picked={picked === o}
                      >
                        <i>{LETTERS[o]}</i>
                        <span>{text}</span>
                      </span>
                    ))}
                  </div>
                  <div className="ex-why">
                    <div className="ex-clip">
                      <div className="ex-note">
                        <p className="ex-fix">
                          {`${picked === null ? "Left blank. " : ""}${right ? "Correct" : "Answer"}: ${LETTERS[item.answer]}, ${item.options[item.answer]}`}
                        </p>
                        <p className="ex-because">{`Why: ${item.note}`}</p>
                      </div>
                    </div>
                  </div>
                  <span className="sr-only">
                    {right ? "Correct. " : picked === null ? "" : "Not quite. "}
                  </span>
                  <svg className="ex-mk" viewBox="0 0 48 48" aria-hidden="true">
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
                </div>
              );
            })}
          </div>
        ))}
        <div className="ex-stampd" aria-hidden="true">
          {`${result.score}/${result.total}`}
          <span>marked</span>
        </div>
        {phase === "scanning" ? (
          <span
            className="ex-beam"
            style={{ animationDuration: `${sweep}ms` }}
            aria-hidden="true"
          >
            <i />
          </span>
        ) : null}
        {phase === "marking" && pen ? (
          <span className="ex-pen" ref={penRef} aria-hidden="true">
            <RedPen />
          </span>
        ) : null}
        <p className="sr-only" role="status">
          {stamped ? `Marked: ${result.score} out of ${result.total}.` : ""}
        </p>
      </section>
      <div className="ex-float">
        {show ? (
          <div className="ex-dim" onClick={finish} aria-hidden="true" />
        ) : null}
        {show ? (
          <p className="ex-hud" aria-hidden="true">
            {marked ? `Score ${count} / ${result.total}` : "Reading your sheet"}
          </p>
        ) : null}
        {show ? (
          <button type="button" className="ex-skip" onClick={finish}>
            Skip
          </button>
        ) : null}
      </div>
    </>
  );
}
