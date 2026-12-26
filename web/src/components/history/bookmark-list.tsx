"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Problem } from "@/components/exam/problem";
import { SavedPractice } from "@/components/history/saved-practice";
import { SavedText } from "@/components/history/saved-text";
import { codeOf } from "@/lib/exam-screen";
import { historyDay } from "@/lib/history-dates";
import type { BookmarkPage } from "@/lib/bookmarks-api";
import type { SavedQuestion } from "@/lib/saved-questions-api";
import { loadBookmarks, toggleBookmark } from "@/lib/bookmark-client";

type Saved = BookmarkPage["items"];

export function BookmarkList() {
  const [items, setItems] = useState<Saved | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, SavedQuestion>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  const readTexts = useCallback(async (page: Saved) => {
    const { fetchSavedQuestions } =
      await import("@/lib/saved-questions-client");
    const found = await fetchSavedQuestions(
      page.map((item) => item.questionId),
    );
    if (found?.length) {
      setTexts((all) => ({
        ...all,
        ...Object.fromEntries(
          found.map((question) => [question.questionId, question]),
        ),
      }));
    }
  }, []);

  useEffect(() => {
    let live = true;
    loadBookmarks().then(
      (result) => {
        if (!live) return;
        if (!result.ok) {
          setFailed(result.error);
          return;
        }
        setItems(result.value.items);
        setNext(result.value.next);
        void readTexts(result.value.items);
      },
      (error: unknown) => {
        if (live) setFailed(codeOf(error));
      },
    );
    return () => {
      live = false;
    };
  }, [round, readTexts]);

  async function more() {
    if (!next || busy) return;
    setBusy(true);
    setNotice(null);
    const result = await loadBookmarks(next);
    if (result.ok) {
      const known = new Set((items ?? []).map((item) => item.questionId));
      const added = result.value.items.filter(
        (item) => !known.has(item.questionId),
      );
      setItems((all) => [...(all ?? []), ...added]);
      setNext(result.value.next);
      void readTexts(added);
    } else {
      setNotice("More saved questions could not be loaded. Try again.");
    }
    setBusy(false);
  }

  async function remove(questionId: string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const result = await toggleBookmark(questionId, false);
    if (result.ok) {
      setItems(
        (all) => all?.filter((item) => item.questionId !== questionId) ?? [],
      );
      setTexts((all) => {
        const copy = { ...all };
        delete copy[questionId];
        return copy;
      });
    } else {
      setNotice("That question could not be removed. Try again.");
    }
    setBusy(false);
  }

  if (failed) {
    return (
      <Problem
        code={failed}
        onRetry={() => {
          setFailed(null);
          setItems(null);
          setRound((value) => value + 1);
        }}
      />
    );
  }
  if (!items) return <p role="status">Loading your saved questions…</p>;
  if (items.length === 0 && !next) {
    return (
      <section className="xm-card">
        <p role="status">You have no saved questions yet.</p>
        <p>Save a question from a finished test and it will appear here.</p>
        <Link href="/tests">Browse your tests</Link>
      </section>
    );
  }

  return (
    <>
      {notice ? <p role="alert">{notice}</p> : null}
      <p role="status">
        {items.length} saved {items.length === 1 ? "question" : "questions"}{" "}
        loaded.
      </p>
      <SavedPractice saved={items} texts={texts} />
      <ol>
        {items.map((item) => (
          <li className="xm-card" key={item.questionId}>
            {texts[item.questionId] ? (
              <SavedText question={texts[item.questionId]} />
            ) : (
              <p>
                Saved question {item.questionId}. Its text is not available from
                a finished test yet.
              </p>
            )}
            <div className="xm-row">
              <span>Saved {historyDay(item.createdAt)}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(item.questionId)}
              >
                Remove bookmark
              </button>
            </div>
          </li>
        ))}
      </ol>
      {next ? (
        <button type="button" disabled={busy} onClick={() => void more()}>
          {busy ? "Loading…" : "Show more saved questions"}
        </button>
      ) : null}
    </>
  );
}
