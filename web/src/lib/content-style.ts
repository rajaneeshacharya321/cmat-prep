import type { ContentFile, ContentProblem } from "./content-check";
import { checkQuestionRecord, OPTION_KEYS } from "./question-schema";

/**
 * Style warnings for question files (docs/CONTENT.md section 4, pipeline step
 * 5). They never fail content:check: each one needs a person's judgement.
 * A file or record that fails the schema is skipped, because content:check
 * already reports it.
 */

type Choice = {
  options: { key: string; text: string }[];
  answer: string;
  why_not: Record<string, string>;
};

/** Set-wide shares mean nothing for a handful of questions. */
const ENOUGH_QUESTIONS = 20;

const CATCH_ALL =
  /\b(all|none|both|neither) of (the above|these|those)\b|\b(both [a-d] and|neither [a-d] nor) [a-d]\b/i;

/** UTF-8 read as Windows-1252, or a character that was already lost. */
const BROKEN_TEXT =
  /\uFFFD|\u00C3[\u0080-\u00BF]|\u00E2[\u20AC\u2026]|\u00C2[\u00A0-\u00BF]/;

/** The value of "25", "1,200", "0.50", "1/2" or "25%"; otherwise null. */
function numberOf(value: string): string | null {
  const match = /^(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*(%?)$/.exec(
    value.trim().replace(/(?<=\d),(?=\d{2,3}\b)/g, ""),
  );
  if (!match) return null;
  const [, top, bottom, percent] = match;
  const result = Number(top) / Number(bottom ?? 1);
  if (!Number.isFinite(result)) return null;
  return `${Number(result.toPrecision(12))}${percent}`;
}

function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsIn);
}

/** Is the right option the only longest one? */
function keyIsLongest({ options, answer }: Choice): boolean {
  return options.every(
    (option) =>
      option.key === answer ||
      option.text.length <
        options.find(({ key }) => key === answer)!.text.length,
  );
}

function choiceWarnings({ options, answer, why_not }: Choice): string[] {
  const warnings: string[] = [];

  for (const option of options) {
    if (CATCH_ALL.test(option.text)) {
      warnings.push(
        `option ${option.key} points at other options ("all of the above" style)`,
      );
    }
  }

  const key = options.find((option) => option.key === answer)!;
  const next = Math.max(
    ...options
      .filter((option) => option !== key)
      .map((option) => option.text.length),
  );
  // Both limits, so that "12" against "7" is not reported.
  if (key.text.length >= next * 1.5 && key.text.length - next >= 12) {
    warnings.push(
      `the right option ${answer} is much longer than every wrong one`,
    );
  }

  const values = new Map<string, string>();
  for (const option of options) {
    const value = numberOf(option.text);
    if (value === null) continue;
    const first = values.get(value);
    if (first === undefined) values.set(value, option.key);
    else {
      warnings.push(
        `options ${first} and ${option.key} are the same number written differently`,
      );
    }
  }

  const reasons = new Map<string, string>();
  for (const [wrong, reason] of Object.entries(why_not)) {
    const same = reason.trim().toLowerCase();
    const first = reasons.get(same);
    if (first === undefined) reasons.set(same, wrong);
    else warnings.push(`why_not ${first} and ${wrong} say the same thing`);
  }

  return warnings;
}

function setWarnings(choices: Choice[]): string[] {
  const total = choices.length;
  if (total < ENOUGH_QUESTIONS) return [];
  const warnings: string[] = [];

  const longest = choices.filter(keyIsLongest).length;
  // Chance is one in four at most.
  if (longest / total > 0.4) {
    warnings.push(
      `the right option is the longest one in ${longest} of ${total} questions: students can guess by length`,
    );
  }

  for (const letter of OPTION_KEYS) {
    const count = choices.filter(({ answer }) => answer === letter).length;
    if (count / total > 0.4 || count / total < 0.1) {
      warnings.push(
        `the answer is ${letter} in ${count} of ${total} questions: spread the letters more evenly`,
      );
    }
  }

  return warnings;
}

export function checkContentStyle(files: ContentFile[]): ContentProblem[] {
  const warnings: ContentProblem[] = [];
  const choices: Choice[] = [];
  // Short stems such as "Choose the correct sentence." repeat on purpose.
  const stems = new Map<string, string>();

  for (const file of files) {
    let data: unknown;
    try {
      data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
    } catch {
      continue;
    }
    const items: unknown[] = Array.isArray(data) ? data : [data];
    items.forEach((item, index) => {
      const result = checkQuestionRecord(item);
      if (!result.ok) return;
      const { record } = result;
      const path = Array.isArray(data) ? `${file.path} [${index}]` : file.path;
      const warn = (message: string) => warnings.push({ path, message });

      const strings = stringsIn(record);
      if (strings.some((value) => BROKEN_TEXT.test(value))) {
        warn("broken characters: save the file as UTF-8");
      }
      if (strings.some((value) => value !== value.trim())) {
        warn("a text starts or ends with a space or line break");
      }
      const dollars = (value: string) => value.match(/(?<!\\)\$/g)?.length ?? 0;
      if (strings.some((value) => dollars(value) % 2 === 1)) {
        warn("a text has an unmatched $ (KaTeX)");
      }

      if (record.type === "numeric") return;
      const questions =
        record.type === "passage_set" ? record.questions : [record];
      for (const question of questions) {
        const choice: Choice = {
          options: question.options,
          answer: question.answer,
          why_not: question.explanation.why_not,
        };
        choices.push(choice);
        const passage =
          record.type === "passage_set" ? record.passage : undefined;
        const stem = `${passage ?? ""} ${question.stem}`
          .toLowerCase()
          .replace(/\s+/g, " ")
          .trim();
        if (stem.length >= 60) {
          const first = stems.get(stem);
          if (first === undefined) stems.set(stem, question.id);
          else {
            warnings.push({
              path,
              message: `${question.id} asks the same text as ${first}: keep one unless they really differ`,
            });
          }
        }
        const place =
          record.type === "passage_set" ? `${path} ${question.id}` : path;
        for (const message of choiceWarnings(choice)) {
          warnings.push({ path: place, message });
        }
      }
    });
  }

  for (const message of setWarnings(choices)) {
    warnings.push({ path: "all files", message });
  }
  return warnings;
}
