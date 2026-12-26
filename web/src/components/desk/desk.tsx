"use client";

import Link from "next/link";
import { SiteChrome } from "../look/site-chrome";
import { type CSSProperties, useSyncExternalStore } from "react";
import { type Attempt, parseAttempt, readAttemptRaw } from "@/lib/attempt";
import { useSignedIn } from "@/lib/supabase/use-signed-in";
import {
  DAILY_GOAL,
  dayLabel,
  parseSheets,
  readSheetsRaw,
  watchSheets,
  type Sheet,
  SPOT_BUBBLES,
  spotFill,
  streak,
  streakLine,
  todayCount,
  todayLine,
  weakSpots,
  weekDays,
} from "@/lib/desk";
import { categoryTrends, trendWords, weekShares } from "@/lib/progress-trend";
import {
  readPlay,
  reducedMotion,
  savePlay,
  watchMotion,
  watchPlay,
} from "@/lib/motion";
import { formatClock, SAMPLE_PAPER_ID, samplePaper } from "@/lib/sample-test";
import { Scribble } from "../look/scribble";
import { DateNote } from "./date-note";
import { NotebookCard } from "./notebook-card";
import { PlanCard } from "./plan-card";
import { ProfilePrompt } from "./profile-prompt";
import { ReadinessCard } from "./readiness-card";
import { SavedQuestionsCard } from "./saved-questions-card";
import { ServerProgressCard } from "./server-progress-card";
import "./desk.css";
import "./desk-redesign.css";

const never = () => () => {};

// The day can change while the tab is open, so the clock is read again every
// half minute, to the minute: the value only changes when the minute does.
const watchClock = (notify: () => void) => {
  const id = window.setInterval(notify, 30000);
  return () => window.clearInterval(id);
};
const minute = () => Math.floor(Date.now() / 60000) * 60000;

// A progress bubble: empty, or filled by hand (the strokes draw themselves).
function Bubble({
  filled,
  seed,
  delay,
}: {
  filled: boolean;
  seed: number;
  delay: number;
}) {
  return (
    <span
      className="bub"
      data-f={filled}
      style={{ "--d": `${delay}ms` } as CSSProperties}
    >
      {filled && <Scribble seed={seed} />}
    </span>
  );
}

function card(order: number) {
  return { "--i": order } as CSSProperties;
}

// The unfinished attempt (T-135): where it stands, with a small bubble for each
// question.
function ContinueCard({ attempt }: { attempt: Attempt }) {
  const total = samplePaper.length;
  const answered = attempt.answers.filter((a) => a !== null).length;
  const current = samplePaper[attempt.index].category;
  const categories = new Set(samplePaper.map((item) => item.category));
  return (
    <section
      className="desk-card"
      data-card="continue"
      aria-labelledby="desk-continue"
      style={card(0)}
    >
      <h2 id="desk-continue">Continue</h2>
      <p className="desk-sub">{`Sample test · question ${attempt.index + 1} of ${total}, ${current} · ${answered} of ${total} answered · ${formatClock(attempt.left)} left. The clock waits for you.`}</p>
      <div className="desk-mini" aria-hidden="true">
        {Array.from(categories, (category) => (
          <div
            className="desk-mrow"
            key={category}
            data-current={category === current}
          >
            <span>{category}</span>
            <div>
              {samplePaper.map((item, i) =>
                item.category === category ? (
                  <i key={item.prompt} data-f={attempt.answers[i] !== null} />
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="desk-row">
        <Link
          className="desk-btn desk-dark"
          href="/sample/resume"
          prefetch={false}
        >
          Continue
        </Link>
        <Link className="desk-btn" href="/sample" prefetch={false}>
          Start a new one
        </Link>
      </p>
    </section>
  );
}

function SheetsCard({ sheets, now }: { sheets: Sheet[]; now: number }) {
  const signedIn = useSignedIn();
  return (
    <section
      className="desk-card"
      data-card="sheets"
      aria-labelledby="desk-sheets"
      style={card(0)}
    >
      <h2 id="desk-sheets">Your sheets</h2>
      <p className="desk-sub">
        {signedIn
          ? "Kept with your account as well as in this browser."
          : "Saved in this browser only, so clearing its data removes them."}
      </p>
      {signedIn && <ProfilePrompt />}
      {sheets.length === 0 && (
        <p>No sheets yet. Submit the sample test and it lands here.</p>
      )}
      <ul className="desk-sheets">
        {sheets.map((sheet) => (
          <li key={sheet.at}>
            <b>{`${sheet.score}/${sheet.total}`}</b>
            <span>
              <strong>{sheet.name ?? "Sample test"}</strong>
              {`${dayLabel(sheet.at, now)} · ${sheet.weakest ? `weakest: ${sheet.weakest}` : "all correct"}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TodayCard({ sheets, now }: { sheets: Sheet[]; now: number }) {
  const count = todayCount(sheets, now);
  return (
    <section
      className="desk-card"
      data-card="today"
      aria-labelledby="desk-today"
      style={card(1)}
    >
      <h2 id="desk-today">Today</h2>
      <p className="desk-sub">{todayLine(count)}</p>
      <div className="bubs" aria-hidden="true">
        {Array.from({ length: DAILY_GOAL }, (_, i) => (
          <Bubble
            key={i}
            filled={i < count}
            seed={i + 7}
            delay={400 + i * 120}
          />
        ))}
      </div>
      <p className="desk-row">
        <Link className="desk-btn" href="/sample" prefetch={false}>
          Do a sheet
        </Link>
      </p>
    </section>
  );
}

function WeekCard({ sheets, now }: { sheets: Sheet[]; now: number }) {
  const days = weekDays(sheets, now);
  const practised = days.filter((day) => day.practised).map((day) => day.name);
  const weeks = weekShares(sheets, now, 4);
  return (
    <section
      className="desk-card"
      data-card="week"
      aria-labelledby="desk-week"
      style={card(2)}
    >
      <h2 id="desk-week">This week</h2>
      <p className="desk-sub">{streakLine(streak(sheets, now))}</p>
      <div
        className="days"
        role="img"
        aria-label={
          practised.length > 0
            ? `Practised on ${practised.join(", ")}`
            : "No practice yet this week"
        }
      >
        {days.map((day, i) => (
          <div
            className="day"
            key={day.name}
            data-practised={day.practised}
            data-today={day.today}
          >
            <Bubble
              filled={day.practised}
              seed={i + 30}
              delay={500 + i * 140}
            />
            <small>{day.letter}</small>
          </div>
        ))}
      </div>
      <div className="week-accuracy">
        <p className="desk-sub">Accuracy by week</p>
        <ul>
          {weeks.map((week, index) => {
            const offset = weeks.length - 1 - index;
            const label =
              offset === 0
                ? "This week"
                : offset === 1
                  ? "Last week"
                  : offset + " weeks ago";
            return (
              <li key={week.start}>
                <span>{label}</span>
                {week.percent === null ? (
                  <small>
                    {week.total === 0
                      ? "No questions yet"
                      : week.total +
                        " questions · " +
                        (10 - week.total) +
                        " more to show accuracy"}
                  </small>
                ) : (
                  <>
                    <small>
                      {week.percent}% · {week.right}/{week.total} right
                    </small>
                    <div
                      className="week-accuracy-track"
                      role="img"
                      aria-label={
                        label +
                        ": " +
                        week.percent +
                        "% accuracy, " +
                        week.right +
                        " of " +
                        week.total +
                        " right"
                      }
                    >
                      <span style={{ width: String(week.percent) + "%" }} />
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function WeakCard({ sheets }: { sheets: Sheet[] }) {
  const spots = weakSpots(sheets);
  const trends = categoryTrends(sheets);
  return (
    <section
      className="desk-card"
      data-card="weak"
      aria-labelledby="desk-weak"
      style={card(3)}
    >
      <h2 id="desk-weak">Weak spots</h2>
      {spots.length === 0 ? (
        <p className="desk-sub">
          Submit a sheet and your weakest categories show here.
        </p>
      ) : (
        <>
          <p className="desk-sub">
            Filled bubble = right, in your last sheets.
          </p>
          {spots.map((spot, row) => {
            const filled = spotFill(spot);
            return (
              <div className="weak" key={spot.category}>
                <span>{spot.category}</span>
                <small>
                  {[
                    `${spot.right} of ${spot.total} right`,
                    trendWords(
                      trends.find((trend) => trend.category === spot.category),
                    ),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </small>
                <div className="bubs" aria-hidden="true">
                  {Array.from({ length: SPOT_BUBBLES }, (_, k) => (
                    <Bubble
                      key={k}
                      filled={k < filled}
                      seed={row * SPOT_BUBBLES + k + 50}
                      delay={700 + row * 160 + k * 90}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

// Your desk (D-037): the working page. Everything on it comes from the sheets
// saved in this browser until accounts exist (D-038).
export function Desk() {
  const raw = useSyncExternalStore(watchSheets, readSheetsRaw, () => null);
  const rawAttempt = useSyncExternalStore(never, readAttemptRaw, () => null);
  const now = useSyncExternalStore(watchClock, minute, () => 0);
  // The show also runs on devices that ask for less motion, unless the visitor
  // switches it off (D-028).
  const calm = useSyncExternalStore(watchMotion, reducedMotion, () => false);
  const play = useSyncExternalStore(watchPlay, readPlay, () => true);
  // Read in the browser only, so the server and the browser never disagree.
  const sheets = raw === null ? null : parseSheets(raw);
  const attempt = parseAttempt(rawAttempt, SAMPLE_PAPER_ID, samplePaper.length);

  return (
    <>
      <SiteChrome current="desk" />
      <main className="desk" data-quiet={calm && !play}>
        <header className="desk-bar">
          <h1>Your desk</h1>
          {calm && (
            <label className="desk-anim">
              <input
                type="checkbox"
                checked={play}
                onChange={(event) => savePlay(event.target.checked)}
              />{" "}
              Animations
            </label>
          )}
          <Link className="desk-btn" href="/sample" prefetch={false}>
            Start a sample test
          </Link>
        </header>
        {sheets && (
          <div className="desk-layout">
            <div className="desk-sidebar">
              <DateNote now={now} />
            </div>
            <section className="desk-main" aria-label="Study progress">
              {attempt && <ContinueCard attempt={attempt} />}
              <div className="desk-cards">
                <TodayCard sheets={sheets} now={now} />
                <WeekCard sheets={sheets} now={now} />
                <WeakCard sheets={sheets} />
                <ServerProgressCard />
                <PlanCard sheets={sheets} now={now} />
                <ReadinessCard sheets={sheets} />
                <NotebookCard now={now} />
                <SavedQuestionsCard />
                <SheetsCard sheets={sheets} now={now} />
              </div>
            </section>
          </div>
        )}
      </main>
    </>
  );
}
