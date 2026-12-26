"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  lazy,
  Suspense,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
} from "react";

import { AccountLink } from "@/components/entry/account-link";
import { Gateway } from "@/components/entry/gateway";
import { Logo } from "@/components/look/logo";
import { SideRail } from "@/components/look/side-rail";
import { SoundToggle } from "@/components/look/sound-toggle";
import { Pencil, placeIn, RedPen } from "@/components/look/tools";
import { brand } from "@/lib/brand";
import { categoryResults, saveSheet, weakestCategory } from "@/lib/desk";
import {
  dealSheet,
  firstDeal,
  gradeSheet,
  verdictFor,
  type Deal,
} from "@/lib/home-demo";
import {
  readPlay,
  reducedMotion,
  savePlay,
  scrollBehavior,
  watchMotion,
  watchPlay,
} from "@/lib/motion";
import {
  cameraFor,
  drawDelay,
  nextSplash,
  penFrames,
  splashLines,
  TIMING,
  type Camera,
} from "@/lib/sheet-effects";
import { playSound } from "@/lib/sound";
import { surpriseAt, type SurpriseId } from "@/lib/surprises";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

import "./home.css";
import "./effects.css";

// What a late chunk becomes if it cannot load (offline).
const unloaded = () => ({ default: () => null });

// Loaded on the first press of "Surprise me", to keep the home page inside its
// script budget. If it cannot load, the press just deals a new sheet.
const Surprise = lazy<ComponentType<{ id: SurpriseId }>>(() =>
  import("./surprises")
    .then((module) => ({ default: module.Surprise }))
    .catch(unloaded),
);

// The paper plane is a toy, so it follows the page.
const PaperPlane = lazy<
  ComponentType<ComponentProps<typeof import("./paper-plane").PaperPlane>>
>(() =>
  import("./paper-plane")
    .then((module) => ({ default: module.PaperPlane }))
    .catch(unloaded),
);

// The invitation is only needed after a scan, so it also loads late.
type SlipProps = ComponentProps<
  typeof import("@/components/entry/admit-slip").AdmitSlip
>;
const AdmitSlip = lazy<ComponentType<SlipProps>>(() =>
  import("@/components/entry/admit-slip")
    .then((module) => ({ default: module.AdmitSlip }))
    .catch(unloaded),
);

type Phase =
  | "fresh"
  | "playing"
  | "lifting"
  | "scanning"
  | "marking"
  | "stamping"
  | "done";
type Wobble = "" | "shake" | "toss";

const LETTERS = ["A", "B", "C", "D"] as const;
const SET_NAMES = "ABCDEFGHJK";

function classes(...names: (string | false)[]): string {
  return names.filter(Boolean).join(" ");
}

export function HomePage() {
  const [toast, setToast] = useState("");
  const [presses, setPresses] = useState(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const calm = useSyncExternalStore(watchMotion, reducedMotion, () => false);
  const play = useSyncExternalStore(watchPlay, readPlay, () => true);
  const still = calm && !play;
  const surprise = presses > 0 ? surpriseAt(presses - 1) : null;

  function say(text: string) {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
  }

  function surpriseMe() {
    if (still) return;
    say(surpriseAt(presses).caption);
    setPresses(presses + 1);
  }

  const hover = () => playSound("hover");

  return (
    <div className={classes("home", play && "play")}>
      <SideRail current="home" />
      <header className="hd">
        <Logo />
        <div className="hd-end">
          <nav className="nav" aria-label="Main">
            <Link
              className="tab"
              href="/tests"
              prefetch={false}
              onPointerEnter={hover}
            >
              Mock tests
            </Link>
            <Link
              className="tab"
              href="/practice"
              prefetch={false}
              onPointerEnter={hover}
            >
              Practice
            </Link>
            <Link
              className="tab"
              href="/guides"
              prefetch={false}
              onPointerEnter={hover}
            >
              Lessons
            </Link>
            <Link className="desk" href="/dashboard" onPointerEnter={hover}>
              Your desk
            </Link>
            <Link
              className="go"
              href="/sample"
              prefetch={false}
              onPointerEnter={hover}
            >
              Take a mock
            </Link>
          </nav>
          <SoundToggle />
          <AccountLink className="signin" />
        </div>
      </header>

      <main className="mn">
        <div className="stage">
          <Gateway />
          <AnswerSheet onSurprise={surpriseMe} calm={calm} play={play} />
          {surprise && !still ? (
            <Suspense fallback={null}>
              <Surprise key={presses} id={surprise.id} />
            </Suspense>
          ) : null}
        </div>
      </main>

      <footer className="ft">
        © {brand.name}. <a href="/privacy">Privacy</a>
      </footer>
      <Suspense fallback={null}>
        <PaperPlane still={still} />
      </Suspense>
      <div className={classes("toast", toast !== "" && "on")} role="status">
        {toast}
      </div>
    </div>
  );
}

function AnswerSheet({
  onSurprise,
  calm,
  play,
}: {
  onSurprise: () => void;
  calm: boolean;
  play: boolean;
}) {
  const [dealt, setDealt] = useState<Deal>(firstDeal);
  const [setNumber, setSetNumber] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    firstDeal.questions.map(() => null),
  );
  const [phase, setPhase] = useState<Phase>("fresh");
  const [name, setName] = useState("");
  const [hint, setHint] = useState("");
  const [wobble, setWobble] = useState<Wobble>("");
  const [camera, setCamera] = useState<Camera | null>(null);
  const [pencil, setPencil] = useState<{
    x: number;
    y: number;
    stroke: number;
  } | null>(null);
  const [splash, setSplash] = useState<number | null>(null);
  const [kept, setKept] = useState(false);
  const [declined, setDeclined] = useState(false);
  const signedIn = useSignedIn();
  const sheetRef = useRef<HTMLElement>(null);
  const afterRef = useRef<HTMLDivElement>(null);
  const slipRef = useRef<HTMLElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const penRef = useRef<HTMLSpanElement>(null);
  const timers = useRef<number[]>([]);
  const pencilTimer = useRef<number | undefined>(undefined);
  // The device wants less motion and the visitor has not turned the show on.
  const quiet = calm && !play;

  const show =
    phase === "lifting" ||
    phase === "scanning" ||
    phase === "marking" ||
    phase === "stamping";
  const busy = show || phase === "done";
  const stamped = phase === "stamping" || phase === "done";
  const marked = phase === "marking" || stamped;
  const result = stamped ? gradeSheet(dealt.questions, answers) : null;
  const verdict = result ? verdictFor(result, name) : "";
  // The slip comes out once the stamp has landed, until it is turned down. A
  // student who is already signed in has no use for it.
  const offerSlip = phase === "done" && kept && !declined && !signedIn;

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms));
  }, []);

  // End of the show, or a skip: flat again, with marks and verdict in place.
  const finish = useCallback(() => {
    clearTimers();
    setCamera(null);
    setPhase("done");
    later(650, () =>
      (slipRef.current ?? afterRef.current)?.scrollIntoView({
        behavior: scrollBehavior(),
        block: "nearest",
      }),
    );
  }, [clearTimers, later]);

  useEffect(() => clearTimers, [clearTimers]);

  // Picked after loading, so the server and the browser never disagree.
  useEffect(() => {
    const id = window.setTimeout(() => setSplash(nextSplash(null)), 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!show) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") finish();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show, finish]);

  // The red pen draws each tick or cross in turn.
  useEffect(() => {
    const sheet = sheetRef.current;
    const pen = penRef.current;
    if (phase !== "marking" || !sheet || !pen) return;
    const marks = [...sheet.querySelectorAll<HTMLElement>(".q")].map(
      (item, i) => {
        const at = placeIn(item, sheet);
        return {
          x: at.x + item.offsetWidth - 44,
          y: at.y + 12,
          right: answers[i] === dealt.questions[i].answer,
        };
      },
    );
    const { frames, duration } = penFrames(marks, sheet.offsetWidth + 40);
    const animation = pen.animate(
      frames.map((frame) => ({
        transform: `translate3d(${frame.x}px, ${frame.y}px, 4px)`,
        offset: frame.offset,
      })),
      { duration, fill: "forwards" },
    );
    return () => animation.cancel();
  }, [phase, answers, dealt]);

  function pick(question: number, option: number, bubble: HTMLElement | null) {
    if (busy) return;
    playSound("pencil");
    setAnswers((current) =>
      current.map((answer, i) => (i === question ? option : answer)),
    );
    setPhase("playing");
    setHint("");
    const sheet = sheetRef.current;
    if (!sheet || !bubble || quiet) return;
    const at = placeIn(bubble, sheet);
    setPencil((current) => ({
      x: at.x + bubble.offsetWidth / 2,
      y: at.y + bubble.offsetHeight / 2,
      stroke: (current?.stroke ?? 0) + 1,
    }));
    window.clearTimeout(pencilTimer.current);
    pencilTimer.current = window.setTimeout(() => setPencil(null), 1200);
  }

  function scan() {
    if (busy) return;
    if (answers.every((answer) => answer === null)) {
      setHint("Fill at least one bubble first.");
      setWobble("shake");
      return;
    }
    const sheet = sheetRef.current;
    if (!sheet) return;
    // The scanned sheet lands on the desk, like a submitted test (T-137).
    const { score, total } = gradeSheet(dealt.questions, answers);
    setKept(
      saveSheet({
        at: Date.now(),
        score,
        total,
        weakest: weakestCategory(dealt.questions, answers),
        answered: answers.filter((a) => a !== null).length,
        parts: categoryResults(dealt.questions, answers),
        name: `Practice sheet, Set ${SET_NAMES[setNumber % SET_NAMES.length]}`,
      }),
    );
    window.clearTimeout(pencilTimer.current);
    setPencil(null);
    if (quiet) {
      playSound("stamp");
      finish();
      return;
    }
    setCamera(
      cameraFor(
        {
          top: sheet.getBoundingClientRect().top,
          width: sheet.offsetWidth,
          height: sheet.offsetHeight,
        },
        window.innerWidth,
        window.innerHeight,
      ),
    );
    setPhase("lifting");
    const marking = TIMING.lift + TIMING.scan;
    const stamping = marking + dealt.questions.length * TIMING.slot + 200;
    later(TIMING.lift, () => {
      setPhase("scanning");
      playSound("scan");
    });
    later(marking, () => setPhase("marking"));
    dealt.questions.forEach((_, i) =>
      later(marking + drawDelay(i), () => playSound("mark")),
    );
    later(stamping, () => {
      setPhase("stamping");
      playSound("stamp");
    });
    later(stamping + TIMING.stamp, finish);
  }

  function again() {
    if (show) return;
    clearTimers();
    playSound("deal");
    window.clearTimeout(pencilTimer.current);
    setPencil(null);
    setWobble("toss");
    sheetRef.current?.scrollIntoView({
      behavior: scrollBehavior(),
      block: "start",
    });
    later(220, () => {
      const next = dealSheet(dealt.pattern);
      setDealt(next);
      setAnswers(next.questions.map(() => null));
      setPhase("fresh");
      setHint("");
      setSetNumber((n) => n + 1);
      setSplash((current) => nextSplash(current));
    });
  }

  return (
    <>
      {show ? (
        <div className="dim" onClick={finish} aria-hidden="true" />
      ) : null}
      <section
        ref={sheetRef}
        className={classes(
          "sheet",
          phase === "fresh" && "fresh",
          show && "lifted",
          stamped && "stamped",
          phase === "done" && "done",
          wobble,
        )}
        style={
          show && camera
            ? ({
                "--cam-y": `${camera.y}px`,
                "--cam-s": camera.scale,
                "--cam-rx": `${camera.rx}deg`,
                "--cam-rz": `${camera.rz}deg`,
              } as CSSProperties)
            : undefined
        }
        aria-labelledby="sheet-title"
        onClick={show ? finish : undefined}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setWobble("");
        }}
      >
        {splash !== null ? (
          <p className="splash" key={splash}>
            {splashLines[splash]}
          </p>
        ) : null}
        <div className="stamp" aria-hidden="true">
          {result ? (
            <>
              {result.score}/{result.total}
              <span>marked</span>
            </>
          ) : null}
        </div>
        <p className="sr-only" role="status">
          {result
            ? `Marked: ${result.score} out of ${result.total}. ${verdict}`
            : ""}
        </p>

        <div className="top">
          <h1 className="title" id="sheet-title">
            CMAT practice sheet
          </h1>
          <span className="set">
            Set {SET_NAMES[setNumber % SET_NAMES.length]}
          </span>
        </div>
        <p className="rule">
          Use a dark pencil. Fill each bubble completely. Then scan it, and your
          sheet gets marked in red pen.
        </p>
        <label className="name">
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            placeholder="write it here"
            autoComplete="off"
          />
        </label>

        <ol className="qs">
          {dealt.questions.map((q, i) => {
            const picked = answers[i];
            const right = picked === q.answer;
            return (
              <li
                key={`${setNumber}-${i}`}
                className={classes("q", marked && (right ? "good" : "bad"))}
                style={
                  {
                    "--d": `${drawDelay(i)}ms`,
                    "--draw": `${TIMING.draw}ms`,
                  } as CSSProperties
                }
              >
                <div className="qh">
                  <b className="no">{i + 1}</b>
                  <span className="cat">{q.category}</span>
                </div>
                <p className="qt">{q.prompt}</p>
                <div className="opts">
                  {q.options.map((text, j) => (
                    <button
                      key={text}
                      type="button"
                      className={classes(
                        "opt",
                        phase === "done" && j === q.answer && "is-answer",
                      )}
                      aria-pressed={picked === j}
                      onClick={(event) =>
                        pick(i, j, event.currentTarget.querySelector("i"))
                      }
                    >
                      <i>{LETTERS[j]}</i>
                      {text}
                    </button>
                  ))}
                </div>
                <p className="note">
                  <span className="sr-only">
                    {right ? "Correct. " : "Not quite. "}
                  </span>
                  {q.note}
                </p>
                <svg className="mk" viewBox="0 0 48 48" aria-hidden="true">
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
              </li>
            );
          })}
        </ol>

        <div className="bar">
          <p className="hint" role="status">
            {hint}
          </p>
          {calm ? (
            <button
              type="button"
              className="motion"
              aria-pressed={play}
              onClick={() => savePlay(!play)}
            >
              <i aria-hidden="true">{play ? "✓" : ""}</i>
              Play animations
              <small>your device asks for less motion</small>
            </button>
          ) : null}
          <button
            className="lucky"
            type="button"
            onClick={() => {
              if (show) return;
              again();
              onSurprise();
            }}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <rect
                x="2"
                y="2"
                width="18"
                height="18"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              />
              <circle cx="7.5" cy="7.5" r="1.7" />
              <circle cx="11" cy="11" r="1.7" />
              <circle cx="14.5" cy="14.5" r="1.7" />
            </svg>
            Surprise me
          </button>
          <button className="scanb" type="button" onClick={scan}>
            Scan my sheet
          </button>
        </div>

        <div className="after" ref={afterRef}>
          <p className="verdict">
            {result ? `${result.score} out of ${result.total}. ${verdict}` : ""}
          </p>
          <div className="acts">
            <Link className="scanb" href="/sample" prefetch={false}>
              Sit the sample test
            </Link>
            <button
              className="lucky"
              type="button"
              ref={againRef}
              onClick={again}
            >
              Deal another sheet
            </button>
          </div>
          {result && kept && (declined || signedIn) ? (
            <p className="kept">
              {signedIn ? "Saved to your account." : "Saved in this browser."}{" "}
              <Link href="/dashboard">See it on your desk</Link>
            </p>
          ) : null}
        </div>

        {phase === "scanning" ? (
          <span
            className="laser"
            style={{ animationDuration: `${TIMING.scan}ms` }}
            aria-hidden="true"
          >
            <i />
          </span>
        ) : null}
        {phase === "marking" ? (
          <span className="tool pen-tool" ref={penRef} aria-hidden="true">
            <RedPen />
          </span>
        ) : null}
        <span
          className={classes(
            "tool",
            "pencil-tool",
            pencil ? "writing" : "rest",
          )}
          style={pencil ? { left: pencil.x, top: pencil.y } : undefined}
          aria-hidden="true"
        >
          <span className="jiggle" key={pencil?.stroke ?? "rest"}>
            <Pencil />
          </span>
        </span>
      </section>
      {offerSlip && result ? (
        <Suspense fallback={null}>
          <AdmitSlip
            ref={slipRef}
            name={name.trim()}
            score={result.score}
            total={result.total}
            onDismiss={() => {
              setDeclined(true);
              againRef.current?.focus({ preventScroll: true });
            }}
          />
        </Suspense>
      ) : null}
      {show ? (
        <button type="button" className="skip" onClick={finish}>
          Skip
        </button>
      ) : null}
    </>
  );
}
