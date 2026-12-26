"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Activity } from "@/lib/activity-api";
import type { HistoryItem, HistoryPage } from "@/lib/attempts-history";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

type Summary = {
  activeDays: number;
  questions: number;
  attempts: number;
  minutes: number;
};

export function summarizeActivity(activity: Activity): Summary {
  return activity.days.reduce<Summary>(
    (summary, day) => ({
      activeDays:
        summary.activeDays + (day.questions > 0 || day.attempts > 0 ? 1 : 0),
      questions: summary.questions + day.questions,
      attempts: summary.attempts + day.attempts,
      minutes: summary.minutes + day.minutes,
    }),
    { activeDays: 0, questions: 0, attempts: 0, minutes: 0 },
  );
}

export function attemptStatusLabel(status: HistoryItem["status"]): string {
  switch (status) {
    case "in_progress":
      return "In progress";
    case "submitted":
      return "Submitted";
    case "expired":
      return "Time expired";
    default:
      return "Unknown status";
  }
}

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function dayLabel(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

// The clients bring the validation library with them, so they are loaded when
// needed and not with the page (T-171). Their errors are read by shape.
const fetchHistory = async (options: { limit: number; before?: string }) =>
  (await import("@/lib/history-client")).fetchHistory(options);
const fetchActivity = async (options: { days: number }) =>
  (await import("@/lib/activity-client")).fetchActivity(options);

const errorCode = (error: unknown) =>
  (error as { code?: unknown } | null)?.code;

function errorText(error: unknown): string {
  const code = errorCode(error);
  switch (code) {
    case "accounts_off":
      return "Accounts are not open yet. Your server history will appear here later.";
    case "not_signed_in":
      return "Your sign-in has ended. Sign in again to see your history.";
    case "offline":
    case "network":
      return "No connection. Check it, then try again.";
    case "rate_limited":
      return "Too many requests. Wait a minute, then try again.";
    default:
      return "Your study history could not be loaded. Try again.";
  }
}

function canRetry(error: unknown): boolean {
  return (error as { retryable?: unknown } | null)?.retryable === true;
}

export type StudyHistoryViewProps = {
  accounts: boolean;
  signedIn: boolean;
  loading: boolean;
  history: HistoryPage | null;
  activity: Activity | null;
  historyError: unknown | null;
  activityError: unknown | null;
  loadingMore: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
};

export function StudyHistoryView({
  accounts,
  signedIn,
  loading,
  history,
  activity,
  historyError,
  activityError,
  loadingMore,
  onRetry,
  onLoadMore,
}: StudyHistoryViewProps) {
  if (!accounts) {
    return (
      <section className="mt-8" aria-labelledby="study-history-title">
        <h2 id="study-history-title" className="text-lg font-semibold">
          Study history
        </h2>
        <p className="mt-2 text-muted-foreground">
          Server-backed attempts and activity will appear here once accounts are
          open.
        </p>
      </section>
    );
  }

  if (!signedIn) {
    return (
      <section className="mt-8" aria-labelledby="study-history-title">
        <h2 id="study-history-title" className="text-lg font-semibold">
          Study history
        </h2>
        <p className="mt-2 text-muted-foreground">
          <Link
            className="underline underline-offset-4"
            href="/sign-in?next=%2Faccount"
          >
            Sign in
          </Link>{" "}
          to see your past attempts and study activity.
        </p>
      </section>
    );
  }

  const summary = activity ? summarizeActivity(activity) : null;

  return (
    <section className="mt-8" aria-labelledby="study-history-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="study-history-title" className="text-lg font-semibold">
          Study history
        </h2>
        <span className="text-sm text-muted-foreground">Your last 30 days</span>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Loading your study history…
        </p>
      ) : null}

      {historyError ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-destructive">{errorText(historyError)}</p>
          {canRetry(historyError) ? (
            <button
              className="text-sm font-medium underline underline-offset-4"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          ) : null}
          {errorCode(historyError) === "not_signed_in" ? (
            <Link
              className="text-sm font-medium underline underline-offset-4"
              href="/sign-in?next=%2Faccount"
            >
              Sign in again
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* One outage fails both requests: say it once. */}
      {activityError &&
      !(
        historyError && errorText(historyError) === errorText(activityError)
      ) ? (
        <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-destructive">{errorText(activityError)}</p>
          {canRetry(activityError) ? (
            <button
              className="text-sm font-medium underline underline-offset-4"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          ) : null}
          {errorCode(activityError) === "not_signed_in" ? (
            <Link
              className="text-sm font-medium underline underline-offset-4"
              href="/sign-in?next=%2Faccount"
            >
              Sign in again
            </Link>
          ) : null}
        </div>
      ) : null}

      {summary ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard label="Questions" value={summary.questions} />
          <SummaryCard label="Tests" value={summary.attempts} />
          <SummaryCard label="Active days" value={summary.activeDays} />
          <SummaryCard label="Study minutes" value={summary.minutes} />
        </dl>
      ) : null}

      {activity ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Current streak: {activity.currentStreak} days · Longest:{" "}
          {activity.longestStreak} days
        </p>
      ) : null}

      <div className="mt-6">
        <h3 className="font-semibold">Past attempts</h3>
        {history && history.items.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No server tests yet.{" "}
            <Link className="underline underline-offset-4" href="/tests">
              Browse tests
            </Link>{" "}
            when you are ready.
          </p>
        ) : null}
        {history && history.items.length > 0 ? (
          <ul className="mt-3 divide-y rounded-lg border">
            {history.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <h4 className="truncate font-medium">{item.title}</h4>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {attemptStatusLabel(item.status)} ·{" "}
                    <time dateTime={item.startedAt}>
                      {dateLabel(item.startedAt)}
                    </time>
                    {item.score !== null && item.total !== null
                      ? ` · ${item.score}/${item.total}`
                      : ""}
                  </p>
                </div>
                <Link
                  className="inline-flex min-h-10 items-center rounded-md border px-3 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={`/tests/${item.id}`}
                >
                  {item.status === "in_progress" ? "Continue" : "Review"}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {history?.next ? (
          <button
            className="mt-3 min-h-10 rounded-md border px-3 text-sm font-medium disabled:opacity-50"
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? "Loading…" : "Load older attempts"}
          </button>
        ) : null}
      </div>

      {activity && summary?.activeDays === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          No study activity recorded in the last 30 days yet.
        </p>
      ) : null}

      {activity && summary && summary.activeDays > 0 ? (
        <div className="mt-6">
          <h3 className="font-semibold">Recent study days</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {activity.days
              .filter((day) => day.questions > 0 || day.attempts > 0)
              .sort((a, b) => a.day.localeCompare(b.day))
              .slice(-6)
              .reverse()
              .map((day) => (
                <li
                  key={day.day}
                  className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2 text-sm"
                >
                  <time dateTime={day.day}>{dayLabel(day.day)}</time>
                  <span className="text-muted-foreground">
                    {day.questions} questions · {day.minutes} min
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function StudyHistory({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();

  if (!accounts || !signedIn) {
    return (
      <StudyHistoryView
        accounts={accounts}
        signedIn={signedIn}
        loading={false}
        history={null}
        activity={null}
        historyError={null}
        activityError={null}
        loadingMore={false}
        onRetry={() => {}}
        onLoadMore={() => {}}
      />
    );
  }

  return <SignedInStudyHistory />;
}

function SignedInStudyHistory() {
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [historyError, setHistoryError] = useState<unknown | null>(null);
  const [activityError, setActivityError] = useState<unknown | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let live = true;

    void Promise.allSettled([
      fetchHistory({ limit: 10 }),
      fetchActivity({ days: 30 }),
    ]).then(([historyResult, activityResult]) => {
      if (!live) return;
      if (historyResult.status === "fulfilled") {
        setHistory(historyResult.value);
        setHistoryError(null);
      } else {
        setHistory(null);
        setHistoryError(historyResult.reason);
      }
      if (activityResult.status === "fulfilled") {
        setActivity(activityResult.value);
        setActivityError(null);
      } else {
        setActivity(null);
        setActivityError(activityResult.reason);
      }
      setLoading(false);
    });

    return () => {
      live = false;
    };
  }, [refresh]);

  async function loadOlder() {
    if (!history?.next || loadingMore) return;
    setLoadingMore(true);
    setHistoryError(null);
    try {
      const next = await fetchHistory({ limit: 10, before: history.next });
      setHistory((current) =>
        current
          ? {
              items: [
                ...current.items,
                ...next.items.filter(
                  (item) => !current.items.some((held) => held.id === item.id),
                ),
              ],
              next: next.next,
            }
          : next,
      );
    } catch (error) {
      setHistoryError(error);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <StudyHistoryView
      accounts={true}
      signedIn={true}
      loading={loading}
      history={history}
      activity={activity}
      historyError={loading ? null : historyError}
      activityError={loading ? null : activityError}
      loadingMore={loadingMore}
      onRetry={() => {
        setLoading(true);
        setRefresh((value) => value + 1);
      }}
      onLoadMore={() => void loadOlder()}
    />
  );
}
