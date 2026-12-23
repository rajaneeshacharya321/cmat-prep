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
