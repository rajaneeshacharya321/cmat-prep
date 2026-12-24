"use client";

import { useEffect, useState } from "react";

import type { Progress } from "@/lib/progress-api";
import { timedFetch } from "@/lib/timed-fetch";
import "@/components/exam/exam.css";

const share = (correct: number, total: number) =>
  total > 0 ? `${correct} of ${total}` : "none";

// An extra on /history: signed out, offline or not set up, it shows nothing and
// the history below says why.
export function SectionProgress() {
  const [progress, setProgress] = useState<Progress | null>(null);

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const response = await timedFetch("/api/progress", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const { parseProgress } = await import("@/lib/progress-api");
        const value = parseProgress(await response.json());
        if (live) setProgress(value);
      } catch {
        // Nothing to show.
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, []);

  if (!progress?.sections.length) return null;
  return (
    <section aria-labelledby="by-section" className="xm-card">
      <h2 id="by-section">By section</h2>
      <p>
        Right answers over {progress.attempts} finished{" "}
        {progress.attempts === 1 ? "test" : "tests"}.
      </p>
      <ul>
        {progress.sections.map((s) => (
          <li key={s.section}>
            {s.section}: {share(s.correct, s.total)} in all,{" "}
            {share(s.recentCorrect, s.recentTotal)} in your last five tests
          </li>
        ))}
      </ul>
    </section>
  );
}
