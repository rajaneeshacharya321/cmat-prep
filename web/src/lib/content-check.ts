import { checkQuestionRecord, type QuestionRecord } from "./question-schema";

export type ContentFile = { path: string; text: string };
export type ContentProblem = { path: string; message: string };
export type ContentReport = {
  files: number;
  records: number;
  problems: ContentProblem[];
};

/** A passage set owns its own id and the ids of its questions. */
function idsOf(record: QuestionRecord): string[] {
  return record.type === "passage_set"
    ? [record.id, ...record.questions.map((question) => question.id)]
    : [record.id];
}

/**
 * Case, spacing and sentence punctuation do not make a question different.
 * Math signs and Nepali vowel marks do, so they are kept. So are "!" (5! is not
 * 5), a decimal point, and a comma or colon between digits (1.5 is not 1:5).
 */
function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.(?!\p{Nd})|(?<!\p{Nd})[,:]|[,:](?!\p{Nd})/gu, " ")
    .replace(/[\s;?"'()[\]\u201C\u201D\u2018\u2019\u0964\u0965]+/g, " ")
    .trim();
}

/** What makes two questions the same: the question text and its options. */
function fingerprintsOf(record: QuestionRecord): string[] {
  const print = (stem: string, options: { text: string }[] = []) =>
    [
      normalise(stem),
      ...options.map((option) => normalise(option.text)).sort(),
    ].join(" | ");

  if (record.type === "numeric") return [print(record.stem)];
  if (record.type === "single_choice") {
    return [print(record.stem, record.options)];
  }
  return record.questions.map((question) =>
    print(`${record.passage} ${question.stem}`, question.options),
  );
}

/**
 * Checks every file (one record, or a list of records), then checks across
 * files: no id is used twice and no question is repeated.
 */
export function checkContentFiles(files: ContentFile[]): ContentReport {
  const problems: ContentProblem[] = [];
  const idPlaces = new Map<string, string>();
  const questionPlaces = new Map<string, string>();
  let records = 0;

  for (const file of files) {
    let data: unknown;
    try {
      data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown error";
      problems.push({ path: file.path, message: `not valid JSON (${reason})` });
      continue;
    }

    const isList = Array.isArray(data);
    const items: unknown[] = Array.isArray(data) ? data : [data];
    items.forEach((item, index) => {
      const place = isList ? `${file.path} [${index}]` : file.path;
      records += 1;

      const result = checkQuestionRecord(item);
      if (!result.ok) {
        for (const message of result.problems) {
          problems.push({ path: place, message });
        }
        return;
      }

      for (const id of idsOf(result.record)) {
        const first = idPlaces.get(id);
        if (first === undefined) {
          idPlaces.set(id, place);
        } else {
          const message = `id ${id} is already used in ${first}`;
          problems.push({ path: place, message });
        }
      }
      for (const print of fingerprintsOf(result.record)) {
        const first = questionPlaces.get(print);
        if (first === undefined) {
          questionPlaces.set(print, place);
        } else {
          const message = `this question repeats one in ${first}`;
          problems.push({ path: place, message });
        }
      }
    });
  }

  return { files: files.length, records, problems };
}
