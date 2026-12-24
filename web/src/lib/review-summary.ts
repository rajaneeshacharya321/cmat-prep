// Per-section results for the review screen (T-070): counts, marks and time,
// from answers that have already been graded. It grades nothing itself.
import type { MockFormat } from "./exam-settings";

export type GradedAnswer = {
  section: string;
  outcome: "right" | "wrong" | "blank";
  /** Time spent on the question, when it was measured. */
  seconds?: number;
};

export type SectionSummary = {
  section: string;
  right: number;
  wrong: number;
  blank: number;
  marks: number;
  /** Right answers out of all questions, 0 to 1. */
  share: number;
  /** Average over the timed questions, or null when none was timed. */
  averageSeconds: number | null;
};

type Marking = Pick<MockFormat, "marksPerCorrect" | "marksLostPerWrong">;

export type SectionResultInput = {
  total: number;
  correct: number;
  wrong: number;
  blank: number;
};

export type SectionResultRow = {
  section: string;
  total: number;
  right: number;
  wrong: number;
  blank: number;
  /** Right answers out of all questions, 0 to 1. */
  share: number;
  marks?: number;
  averageSeconds?: number;
};

type SectionMarking = {
  marksPerCorrect: number;
  marksLostPerWrong: number;
};

type SectionQuestionTime = {
  section: string;
  secondsSpent?: number | null;
};

// The attempt API currently returns counts, not per-section marks or time.
// This view keeps the screen honest and never derives missing fields.
export function sectionResultRows(
  sections: Readonly<Record<string, SectionResultInput>>,
  marking?: SectionMarking,
  questions?: readonly SectionQuestionTime[],
  timingTracked = false,
): SectionResultRow[] {
  return Object.entries(sections).map(([section, result]) => {
    const row: SectionResultRow = {
      section,
      total: result.total,
      right: result.correct,
      wrong: result.wrong,
      blank: result.blank,
      share: result.total > 0 ? result.correct / result.total : 0,
    };
    if (marking) {
      row.marks =
        result.correct * marking.marksPerCorrect -
        result.wrong * marking.marksLostPerWrong;
    }
    if (timingTracked && questions) {
      const inSection = questions.filter(
        (question) => question.section === section,
      );
      row.averageSeconds = inSection.length
        ? Math.round(
            inSection.reduce(
              (total, question) => total + (question.secondsSpent ?? 0),
              0,
            ) / inSection.length,
          )
        : 0;
    }
    return row;
  });
}

/** Sections come out in the order they first appear in the answers. */
export function sectionSummaries(
  answers: readonly GradedAnswer[],
  marking: Marking,
): SectionSummary[] {
  const groups = new Map<string, GradedAnswer[]>();
  for (const answer of answers) {
    const group = groups.get(answer.section);
    if (group) group.push(answer);
    else groups.set(answer.section, [answer]);
  }

  return [...groups].map(([section, group]) => {
    const count = (outcome: GradedAnswer["outcome"]) =>
      group.filter((answer) => answer.outcome === outcome).length;
    const right = count("right");
    const wrong = count("wrong");
    const times = group.flatMap(({ seconds }) =>
      seconds !== undefined && Number.isFinite(seconds) && seconds >= 0
        ? [seconds]
        : [],
    );

    return {
      section,
      right,
      wrong,
      blank: count("blank"),
      marks:
        right * marking.marksPerCorrect - wrong * marking.marksLostPerWrong,
      share: right / group.length,
      averageSeconds: times.length
        ? times.reduce((sum, value) => sum + value, 0) / times.length
        : null,
    };
  });
}
