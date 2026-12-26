"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { parseSheets, readSheetsRaw, watchSheets } from "@/lib/desk";
import { readExamDate, watchExamDate } from "@/lib/exam-date";
import { pairedCalendarDay } from "@/lib/paired-calendar-day";
import { buildStudyPlan, planDayLabel, planLine } from "@/lib/study-plan";
import {
  parsePlanDone,
  readPlanDoneRaw,
  setPlanDayDone,
  watchPlanDone,
} from "@/lib/study-plan-progress";
import {
  parseStudyProfile,
  readStudyProfileRaw,
  watchStudyProfile,
} from "@/lib/study-profile";
import { samplePaper } from "@/lib/sample-test";

const categories = Array.from(
  new Set(samplePaper.map((question) => question.category)),
);

export function StudyPlanView() {
  const sheetsRaw = useSyncExternalStore(
    watchSheets,
    readSheetsRaw,
    () => "[]",
  );
  const examDate = useSyncExternalStore(
    watchExamDate,
    readExamDate,
    () => null,
  );
  const profileRaw = useSyncExternalStore(
    watchStudyProfile,
    readStudyProfileRaw,
    () => "",
  );
  const doneRaw = useSyncExternalStore(
    watchPlanDone,
    readPlanDoneRaw,
    () => "[]",
  );
  const [now, setNow] = useState(0);
  const [storageBlocked, setStorageBlocked] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const sheets = useMemo(() => parseSheets(sheetsRaw), [sheetsRaw]);
  const profile = useMemo(() => parseStudyProfile(profileRaw), [profileRaw]);
  const completed = useMemo(() => new Set(parsePlanDone(doneRaw)), [doneRaw]);
  const plan = useMemo(
    () =>
      buildStudyPlan({
        categories,
        sheets,
        examDate,
        now,
        dailyMinutes: profile.dailyMinutes,
      }),
    [sheets, examDate, now, profile.dailyMinutes],
  );

  function toggle(date: string) {
    const saved = setPlanDayDone(date, !completed.has(date));
    setStorageBlocked(!saved);
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">
            YOUR DESK / STUDY PLAN
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">
            Your study plan
          </h1>
        </div>
        <Link
          className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
          href="/dashboard"
        >
          Back to your desk
        </Link>
      </div>

      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
        <p className="text-muted-foreground">{planLine(plan.daysLeft)}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-muted p-4">
            <p className="text-sm text-muted-foreground">Daily study time</p>
            <p className="mt-1 text-xl font-semibold">
              {profile.dailyMinutes === null
                ? "Not set"
                : `${profile.dailyMinutes} minutes`}
            </p>
          </div>
          <div className="rounded-lg bg-muted p-4">
            <p className="text-sm text-muted-foreground">
              Saved practice sheets
            </p>
            <p className="mt-1 text-xl font-semibold">{sheets.length}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          The plan is rebuilt from your saved practice, exam date and daily
          study time. Untried categories come first, followed by the topics that
          need more practice.
        </p>
      </section>

      {storageBlocked ? (
        <p
          className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
          role="alert"
        >
          This browser blocked storage, so that completion mark could not be
          saved.
        </p>
      ) : null}

      <section className="mt-8" aria-labelledby="plan-days-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="plan-days-heading" className="text-xl font-bold">
              Next {plan.days.length} days
            </h2>
            <p className="text-sm text-muted-foreground">
              Mark a day complete when you finish its planned practice.
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {completed.size} manual completion marks
          </p>
        </div>

        {plan.days.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-6 text-card-foreground">
            <h3 className="font-semibold">No study days left in this plan</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Your exam date is today. Use the desk for a calm final review.
            </p>
          </div>
        ) : (
          <ol className="grid gap-3">
            {plan.days.map((day, index) => {
              const done = completed.has(day.date);
              return (
                <li
                  key={day.date}
                  className="rounded-xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5"
                  data-plan-day={day.date}
                  data-complete={done}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-muted-foreground">
                        Day {index + 1} · {planDayLabel(day.date, now)} ·{" "}
                        {pairedCalendarDay(day.date) ?? day.date}
                      </p>
                      <h3 className="mt-1 text-lg font-bold">{day.category}</h3>
                      {day.extra?.length ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          Also practise: {day.extra.join(", ")}
                        </p>
                      ) : null}
                      <p className="mt-2 text-sm">
                        {day.questions} questions
                        {profile.dailyMinutes === null
                          ? " · Set your daily study time in your profile to tune the plan"
                          : ` · ${profile.dailyMinutes} minute target`}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={done}
                      onClick={() => toggle(day.date)}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {done ? "Completed · undo" : "Mark complete"}
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Manual completion is browser-only and separate from your
                    automatic daily question goal. It does not change scores or
                    sheet history.
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </main>
  );
}
