"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Problem } from "@/components/exam/problem";
import type { Activity } from "@/lib/activity-api";
import type { HistoryItem } from "@/lib/attempts-history";
import type { SavedQuestion } from "@/lib/saved-questions-api";
import { loadBookmarks, toggleBookmark } from "@/lib/bookmark-client";
import type { BookmarkPage } from "@/lib/bookmarks-api";
import { codeOf } from "@/lib/exam-screen";
import { historyDay as day } from "@/lib/history-dates";
import "@/components/exam/exam.css";
import { SavedPractice } from "./saved-practice";
import { SavedText } from "./saved-text";

type Saved = BookmarkPage["items"];

// The history and activity clients bring the validation library, so they are
// loaded when needed and not with the page (T-171).
const historyPage = async (before: string | null) =>
  (await import("@/lib/history-client")).fetchHistory({ limit: 20, before });
const activityNow = async () =>
  (await import("@/lib/activity-client")).fetchActivity({ days: 30 });

export function HistoryView() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [moreSaved, setMoreSaved] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, SavedQuestion>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  // The text of saved questions from finished tests. Without it the ids show.
  const readTexts = useCallback(async (page: Saved) => {
    const { fetchSavedQuestions } =
      await import("@/lib/saved-questions-client");
    const found = await fetchSavedQuestions(page.map((b) => b.questionId));
    if (found?.length) {
      setTexts((all) => ({
        ...all,
        ...Object.fromEntries(found.map((q) => [q.questionId, q])),
      }));
    }
  }, []);

  useEffect(() => {
    let live = true;
    historyPage(null).then(
      (page) => {
        if (!live) return;
        setItems(page.items);
        setNext(page.next);
        // The other two are extras: if one fails, the attempts still show.
        activityNow().then(
          (value) => live && setActivity(value),
          () => live && setNotice("Your activity could not be loaded."),
        );
        loadBookmarks().then((result) => {
          if (!live) return;
          if (result.ok) {
            setSaved(result.value.items);
            void readTexts(result.value.items);
            setMoreSaved(result.value.next);
          } else setNotice("Your saved questions could not be loaded.");
        });
      },
      (error: unknown) => {
        if (live) setFailed(codeOf(error));
      },
    );
    return () => {
      live = false;
    };
  }, [round, readTexts]);

  const older = useCallback(async () => {
    if (!next) return;
    setBusy(true);
    setNotice(null);
    try {
      const page = await historyPage(next);
      setItems((all) => [...(all ?? []), ...page.items]);
      setNext(page.next);
    } catch {
      setNotice("Older attempts could not be loaded. Try again.");
    }
    setBusy(false);
  }, [next]);

  async function olderSaved() {
    if (!moreSaved) return;
    setBusy(true);
    setNotice(null);
    const result = await loadBookmarks(moreSaved);
    if (result.ok) {
      setSaved((all) => [...(all ?? []), ...result.value.items]);
      void readTexts(result.value.items);
      setMoreSaved(result.value.next);
    } else {
      setNotice("More saved questions could not be loaded. Try again.");
    }
    setBusy(false);
  }

  async function remove(questionId: string) {
    const result = await toggleBookmark(questionId, false);
    if (result.ok) {
      setSaved(
        (all) => all?.filter((b) => b.questionId !== questionId) ?? null,
      );
    } else {
      setNotice("That question could not be removed. Try again.");
    }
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
  if (!items) return <p role="status">Loading your history…</p>;
  return (
    <>
      {notice ? <p role="alert">{notice}</p> : null}
      {activity ? (
        <section className="xm-card">
          <h2>Your practice</h2>
          <p>
            Current streak: {activity.currentStreak} · Longest:{" "}
            {activity.longestStreak} (days in a row)
          </p>
          <ul>
            {activity.days
              .filter((d) => d.attempts > 0)
              .map((d) => (
                <li key={d.day}>
                  {day(d.day)}: {d.attempts} finished, {d.questions} answered,{" "}
                  {d.minutes} min
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2>Your attempts</h2>
        {items.length === 0 ? (
          <p>
            Nothing yet. <Link href="/tests">Take a test</Link>
          </p>
        ) : (
          <ul>
            {items.map((item) => (
              <li key={item.id} className="xm-card">
                <Link href={`/tests/${item.id}`}>{item.title}</Link>
                <p>
                  {day(item.startedAt)} ·{" "}
                  {item.status === "in_progress"
                    ? "Not finished: open it to carry on"
                    : `Score ${item.score ?? "not available"}, ${item.total ?? 0} in total${item.status === "expired" ? ", time ran out" : ""}`}
                </p>
              </li>
            ))}
          </ul>
        )}
        {next ? (
          <div className="xm-row">
            <button type="button" disabled={busy} onClick={older}>
              {busy ? "Loading…" : "Show older attempts"}
            </button>
          </div>
        ) : null}
      </section>

      {saved?.length || moreSaved ? (
        <section>
          <h2>Saved questions</h2>
          <SavedPractice saved={saved ?? []} texts={texts} />
          <ul>
            {saved?.map((b) => (
              <li key={b.questionId} className="xm-card">
                {texts[b.questionId] ? (
                  <SavedText question={texts[b.questionId]} />
                ) : (
                  <p>{b.questionId}</p>
                )}
                <div className="xm-row">
                  <span>Saved {day(b.createdAt)}</span>
                  <button type="button" onClick={() => remove(b.questionId)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {moreSaved ? (
            <div className="xm-row">
              <button type="button" disabled={busy} onClick={olderSaved}>
                {busy ? "Loading…" : "Show more saved questions"}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
