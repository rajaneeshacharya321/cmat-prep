import { z } from "zod";

/**
 * Question record schema v1 (T-023). One schema serves the admin form, bulk
 * import and tests. The rules come from docs/CONTENT.md section 2: a record
 * without a method, or without a why_not for any wrong option, is rejected.
 * Nothing reaches "expert_reviewed" or "published" without a named reviewer
 * and a date (D-018).
 */

/** A test keeps this list equal to the sections in exam_settings. */
export const QUESTION_SECTIONS = [
  "verbal",
  "quantitative",
  "logical",
  "general-awareness",
] as const;
export const OPTION_KEYS = ["A", "B", "C", "D"] as const;
export const QUESTION_STATUSES = [
  "draft",
  "self_checked",
  "blind_solved",
  "expert_reviewed",
  "published",
  "retired",
] as const;
export const QUESTION_LANGUAGES = ["en", "ne"] as const;
export const SOURCE_KINDS = [
  "original",
  "adapted",
  "licensed",
  "past-paper",
] as const;

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isWebAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const text = z
  .string()
  .refine((value) => value.trim().length > 0, "must not be empty");
const isoDate = z
  .string()
  .refine(isRealDate, "write a real date as YYYY-MM-DD");
const webAddress = z
  .string()
  .refine(isWebAddress, "must be a full http or https address");
const questionId = z.string().regex(/^QA-\d{4,}$/, "ids look like QA-0001");
const setId = z.string().regex(/^QS-\d{4,}$/, "set ids look like QS-0001");

const options = z
  .array(z.strictObject({ key: z.enum(OPTION_KEYS), text }))
  .length(4, "exactly four options (A to D) are required");

const method = z
  .array(text)
  .min(1, "a method of 1 to 5 steps is required")
  .max(5, "keep the method to 5 steps or fewer");

const explanationShape = {
  answer_line: text,
  method,
  shortcut: text.optional(),
  trap: text.optional(),
  concept_link: text.optional(),
};
const numericExplanation = z.strictObject(explanationShape);
const choiceExplanation = z.strictObject({
  ...explanationShape,
  why_not: z.record(z.string(), text),
});

const source = z.strictObject({
  kind: z.enum(SOURCE_KINDS),
  note: text.optional(),
});

/** Fields of a whole record. A passage set stores them once for its questions. */
const recordShape = {
  section: z.enum(QUESTION_SECTIONS),
  topic: text,
  subtopic: text.optional(),
  language: z.enum(QUESTION_LANGUAGES),
  source,
  status: z.enum(QUESTION_STATUSES),
  author: text,
  reviewer: text.nullable(),
  reviewed_on: isoDate.nullable(),
  /** Required for general awareness. */
  valid_until: isoDate.optional(),
  source_url: webAddress.optional(),
};

/** Fields of every single question. */
const questionShape = {
  difficulty: z.number().int().min(1).max(5),
  target_time_sec: z.number().int().min(10).max(600),
  stem: text,
};

type Report = (path: (string | number)[], message: string) => void;

function reportTo(ctx: Pick<z.RefinementCtx, "addIssue">): Report {
  return (path, message) => ctx.addIssue({ code: "custom", path, message });
}

const PLACEHOLDER = /\b(TODO|TBD|FIXME)\b|lorem ipsum/i;

function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsIn);
}

type RecordFields = {
  section: (typeof QUESTION_SECTIONS)[number];
  status: (typeof QUESTION_STATUSES)[number];
  source: { kind: (typeof SOURCE_KINDS)[number]; note?: string };
  reviewer: string | null;
  reviewed_on: string | null;
  valid_until?: string;
  source_url?: string;
};

function checkRecord(record: RecordFields, report: Report) {
  const needsReviewer =
    record.status === "expert_reviewed" || record.status === "published";
  if (needsReviewer && (!record.reviewer || !record.reviewed_on)) {
    report(
      ["reviewer"],
      `status ${record.status} needs a named human reviewer and the date they reviewed (D-018)`,
    );
  }
  if (record.section === "general-awareness") {
    if (!record.valid_until) {
      report(["valid_until"], "general awareness needs valid_until");
    }
    if (!record.source_url) {
      report(["source_url"], "general awareness needs source_url");
    }
  }
  if (record.source.kind !== "original" && !record.source.note) {
    report(
      ["source", "note"],
      `source kind ${record.source.kind} needs a note that says where it comes from`,
    );
  }
  for (const value of stringsIn(record)) {
    if (PLACEHOLDER.test(value)) {
      report([], `placeholder text is not allowed: "${value.slice(0, 40)}"`);
    }
  }
}

type ChoiceFields = {
  options: { key: string; text: string }[];
  answer: string;
  explanation: { why_not: Record<string, string> };
};

function checkChoice(question: ChoiceFields, report: Report) {
  const keys = question.options.map(({ key }) => key);
  if (keys.join("") !== OPTION_KEYS.join("")) {
    report(["options"], "options must be A, B, C, D in that order");
  }
  const texts = question.options.map((option) =>
    option.text.trim().toLowerCase(),
  );
  if (new Set(texts).size !== texts.length) {
    report(["options"], "two options have the same text");
  }
  const wrong = keys.filter((key) => key !== question.answer);
  for (const key of wrong) {
    if (!question.explanation.why_not[key]) {
      report(
        ["explanation", "why_not", key],
        `explain why option ${key} is wrong`,
      );
    }
  }
  for (const key of Object.keys(question.explanation.why_not)) {
    if (!wrong.includes(key)) {
      report(
        ["explanation", "why_not", key],
        key === question.answer
          ? `${key} is the correct answer, so it gets no why_not`
          : `${key} is not an option`,
      );
    }
  }
}

export const singleChoiceSchema = z
  .strictObject({
    id: questionId,
    type: z.literal("single_choice"),
    ...recordShape,
    ...questionShape,
    options,
    answer: z.enum(OPTION_KEYS),
    explanation: choiceExplanation,
  })
  .superRefine((record, ctx) => {
    checkRecord(record, reportTo(ctx));
    checkChoice(record, reportTo(ctx));
  });

export const numericSchema = z
  .strictObject({
    id: questionId,
    type: z.literal("numeric"),
    ...recordShape,
    ...questionShape,
    answer: z.number(),
    tolerance: z.number().min(0),
    unit: text.optional(),
    explanation: numericExplanation,
  })
  .superRefine((record, ctx) => checkRecord(record, reportTo(ctx)));

const passageQuestionSchema = z
  .strictObject({
    id: questionId,
    ...questionShape,
    options,
    answer: z.enum(OPTION_KEYS),
    explanation: choiceExplanation,
  })
  .superRefine((question, ctx) => checkChoice(question, reportTo(ctx)));

export const passageSetSchema = z
  .strictObject({
    id: setId,
    type: z.literal("passage_set"),
    ...recordShape,
    passage: text,
    questions: z
      .array(passageQuestionSchema)
      .min(2, "a passage set needs at least 2 questions")
      .max(8, "a passage set holds at most 8 questions"),
  })
  .superRefine((record, ctx) => checkRecord(record, reportTo(ctx)));

export type SingleChoiceQuestion = z.infer<typeof singleChoiceSchema>;
export type NumericQuestion = z.infer<typeof numericSchema>;
export type PassageSet = z.infer<typeof passageSetSchema>;
export type QuestionRecord =
  SingleChoiceQuestion | NumericQuestion | PassageSet;

export type QuestionCheck =
  { ok: true; record: QuestionRecord } | { ok: false; problems: string[] };

const SCHEMAS = {
  single_choice: singleChoiceSchema,
  numeric: numericSchema,
  passage_set: passageSetSchema,
} as const;

/** Checks one record. A problem reads like "explanation.method: a method ...". */
export function checkQuestionRecord(data: unknown): QuestionCheck {
  const type = (data as { type?: unknown } | null)?.type;
  if (
    type !== "single_choice" &&
    type !== "numeric" &&
    type !== "passage_set"
  ) {
    return {
      ok: false,
      problems: ["type: must be single_choice, numeric or passage_set"],
    };
  }
  const parsed = SCHEMAS[type].safeParse(data);
  if (parsed.success) return { ok: true, record: parsed.data };
  return {
    ok: false,
    problems: parsed.error.issues.map(
      (issue) =>
        `${issue.path.map(String).join(".") || "(record)"}: ${issue.message}`,
    ),
  };
}
