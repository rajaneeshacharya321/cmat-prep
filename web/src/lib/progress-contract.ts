// Shared, dependency-free response contract for the progress API and browser.
export type ProgressSection = {
  section: string;
  total: number;
  correct: number;
  wrong: number;
  blank: number;
  recentTotal: number;
  recentCorrect: number;
};

export type SectionTiming = {
  section: string;
  timedQuestions: number;
  totalSeconds: number;
  averageSeconds: number | null;
};

export type ProgressTiming = {
  timedQuestions: number;
  totalSeconds: number;
  averageSeconds: number | null;
  sections: SectionTiming[];
};

export type Progress = {
  attempts: number;
  sections: ProgressSection[];
  timing: ProgressTiming;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 0;
}

function average(value: unknown): value is number | null {
  return value === null || count(value);
}

export function parseProgress(raw: unknown): Progress | null {
  if (
    !record(raw) ||
    !count(raw.attempts) ||
    !Array.isArray(raw.sections) ||
    raw.sections.length > 100 ||
    !record(raw.timing) ||
    !count(raw.timing.timedQuestions) ||
    !count(raw.timing.totalSeconds) ||
    !average(raw.timing.averageSeconds) ||
    !Array.isArray(raw.timing.sections) ||
    raw.timing.sections.length > 100
  ) {
    return null;
  }
  if (
    (raw.timing.timedQuestions === 0 && raw.timing.averageSeconds !== null) ||
    (raw.timing.timedQuestions > 0 && raw.timing.averageSeconds === null)
  ) {
    return null;
  }

  const sections: ProgressSection[] = [];
  for (const item of raw.sections) {
    if (
      !record(item) ||
      typeof item.section !== "string" ||
      !count(item.total) ||
      !count(item.correct) ||
      !count(item.wrong) ||
      !count(item.blank) ||
      !count(item.recentTotal) ||
      !count(item.recentCorrect)
    ) {
      return null;
    }
    sections.push({
      section: item.section,
      total: item.total,
      correct: item.correct,
      wrong: item.wrong,
      blank: item.blank,
      recentTotal: item.recentTotal,
      recentCorrect: item.recentCorrect,
    });
  }

  const timingSections: SectionTiming[] = [];
  for (const item of raw.timing.sections) {
    if (!record(item)) return null;
    const section = item.section;
    const timedQuestions = item.timedQuestions;
    const totalSeconds = item.totalSeconds;
    const averageSeconds = item.averageSeconds;
    if (
      typeof section !== "string" ||
      !count(timedQuestions) ||
      !count(totalSeconds) ||
      !average(averageSeconds)
    ) {
      return null;
    }
    if (
      (timedQuestions === 0 && averageSeconds !== null) ||
      (timedQuestions > 0 && averageSeconds === null)
    ) {
      return null;
    }
    timingSections.push({
      section,
      timedQuestions,
      totalSeconds,
      averageSeconds,
    });
  }

  return {
    attempts: raw.attempts,
    sections,
    timing: {
      timedQuestions: raw.timing.timedQuestions,
      totalSeconds: raw.timing.totalSeconds,
      averageSeconds: raw.timing.averageSeconds,
      sections: timingSections,
    },
  };
}
