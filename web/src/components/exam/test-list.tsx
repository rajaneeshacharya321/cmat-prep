"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { TestList as List } from "@/lib/tests-api";
import { codeOf } from "@/lib/exam-screen";
import { Problem } from "./problem";
import "./exam.css";

export function TestList() {
  const router = useRouter();
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  // The page can be kept alive while hidden, so clear "Opening…" on leaving.
  useEffect(() => () => setStarting(null), []);

  useEffect(() => {
    let live = true;
    // Loaded when needed: it brings the validation library with it (T-171).
    const load = import("@/lib/tests-client");
    load
      .then(({ fetchTests }) => fetchTests())
      .then(
        (next) => {
          if (live) setList(next);
        },
        (error: unknown) => {
          if (live) {
            setFailed(codeOf(error));
          }
        },
      );
    return () => {
      live = false;
    };
  }, [round]);

  const retry = useCallback(() => {
    setFailed(null);
    setRound((n) => n + 1);
  }, []);

  async function start(slug: string) {
    setStarting(slug);
    setFailed(null);
    try {
      const { createAttemptClient } = await import("@/lib/attempt-client");
      // Gives back the open attempt when there is one.
      const view = await createAttemptClient().start(slug);
      router.push(`/tests/${view.id}`);
    } catch (error) {
      setFailed(codeOf(error));
      setStarting(null);
    }
  }

  if (failed) {
    return (
      <Problem
        code={failed}
        onRetry={failed === "not_set_up" ? undefined : retry}
      />
    );
  }
  if (!list) return <p role="status">Loading tests…</p>;
  if (list.items.length === 0) {
    return <p>No test is published yet.</p>;
  }
  return (
    <ul>
      {list.items.map((test) => (
        <li key={test.slug} className="xm-card">
          <h2>{test.title}</h2>
          <p>
            {test.questionCount} in total · {test.durationMinutes} minutes ·{" "}
            {test.marksPerCorrect} for a right answer, {test.marksLostPerWrong}{" "}
            off for a wrong one
          </p>
          <div className="xm-row">
            <button
              type="button"
              disabled={starting !== null}
              onClick={() => start(test.slug)}
            >
              {starting === test.slug
                ? "Opening…"
                : test.inProgress
                  ? "Resume"
                  : "Start"}
            </button>
            {test.attempts ? (
              <span>Attempts so far: {test.attempts}</span>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
