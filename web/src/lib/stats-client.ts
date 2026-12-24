// Browser side of /api/editor/stats/<slug> (t237): ask and check the answer.

import { timedFetch } from "./timed-fetch";

export type QuestionStat = {
  position: number;
  section: string;
  stem: string;
  options: string[];
  kind: "choice" | "numeric";
  correct: number | null;
  correctNumber: number | null;
  right: number;
  wrong: number;
  blank: number;
  picks: number[];
};

export type TestStats = {
  slug: string;
  title: string;
  attempts: number;
  questions: QuestionStat[];
};

export type StatsAnswer =
  { ok: true; value: TestStats } | { ok: false; error: string };

export function parseStats(raw: unknown): TestStats | null {
  const stats = raw as Partial<TestStats> | null;
  if (
    typeof stats?.slug !== "string" ||
    typeof stats.title !== "string" ||
    typeof stats.attempts !== "number" ||
    !Array.isArray(stats.questions)
  ) {
    return null;
  }
  const valid = stats.questions.every(
    (q) =>
      typeof q?.position === "number" &&
      typeof q.stem === "string" &&
      typeof q.section === "string" &&
      typeof q.right === "number" &&
      typeof q.wrong === "number" &&
      typeof q.blank === "number" &&
      Array.isArray(q.options) &&
      Array.isArray(q.picks),
  );
  return valid ? (stats as TestStats) : null;
}

export async function fetchStats(
  slug: string,
  fetcher: typeof fetch = timedFetch,
): Promise<StatsAnswer> {
  let response: Response;
  try {
    response = await fetcher(`/api/editor/stats/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (data as { error?: unknown } | null)?.error;
    return {
      ok: false,
      error: typeof code === "string" ? code : "server_error",
    };
  }
  const value = parseStats(data);
  return value ? { ok: true, value } : { ok: false, error: "server_error" };
}

const MIN_ANSWERS = 10;

// A reason to look at a question again, only once enough students have answered:
// a wrong option picked more often than the key, or fewer than one in five right.
export function warning(q: QuestionStat): string | null {
  const answered = q.right + q.wrong;
  if (answered < MIN_ANSWERS) return null;
  if (q.kind === "choice" && q.correct !== null) {
    const key = q.picks[q.correct] ?? 0;
    if (q.picks.some((n, i) => i !== q.correct && n > key)) {
      return "A wrong option is picked more often than the key.";
    }
  }
  return q.right * 5 < answered
    ? "Fewer than one in five got this right."
    : null;
}
