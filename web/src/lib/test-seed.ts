// Seeding tests into the database (BACKEND.md box 8). A test is a small file in
// content/tests/ that names the questions to use, in order. This file turns the
// checked question records into one SQL script that fills public.tests,
// public.test_questions and public.answer_keys (supabase/migrations/
// 20261216000000_attempts.sql). The script is plain SQL in one transaction, so
// no key or password passes through our code: the user pastes it into the
// Supabase SQL editor, or runs it with psql.

import type { ContentFile, ContentProblem } from "./content-check";
import {
  OPTION_KEYS,
  checkQuestionRecord,
  type NumericQuestion,
  type PassageSet,
  type QuestionRecord,
} from "./question-schema";
import { z } from "zod";

/** The same ceiling as save_answers in the database. */
export const MAX_TEST_QUESTIONS = 500;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const testDefinitionSchema = z.strictObject({
  slug: z
    .string()
    .max(60)
    .regex(SLUG, "use lower-case words joined by hyphens, like mock-1"),
  title: z
    .string()
    .max(120)
    .refine((value) => value.trim().length > 0, "must not be empty")
    .refine((value) => !value.includes("\u0000"), "has a null character"),
  duration_minutes: z.number().int().min(1).max(600),
  marks_per_correct: z.number().positive().max(1000),
  marks_lost_per_wrong: z.number().min(0).max(1000).default(0),
  /** A request. The seed only publishes when every question is published. */
  published: z.boolean().default(false),
  /** QA ids, or QS ids for a whole passage set, in the order of the test. */
  questions: z
    .array(
      z.string().regex(/^Q[AS]-\d{4,}$/, "ids look like QA-0001 or QS-0001"),
    )
    .min(1)
    .max(MAX_TEST_QUESTIONS),
});

export type TestDefinition = z.infer<typeof testDefinitionSchema>;

/** The tables hold numbers below this size (the migration checks abs(x) < 1e15). */
export const MAX_NUMERIC_SIZE = 1e15;
/** The unit column holds at most this many characters. */
export const MAX_UNIT_LENGTH = 40;

export type SeedQuestion = {
  position: number;
  questionId: string;
  section: string;
  stem: string;
  /** Four options for a choice question, none for a numeric one. */
  options: string[];
  /** 'numeric' needs the migration 20261219000000_numeric_questions.sql. */
  kind: "choice" | "numeric";
  /** Only for a numeric question, as in the record (the student sees it). */
  unit?: string;
  /** 0 to 3, the index of the right option. null for a numeric question. */
  correct: number | null;
  /** The key of a numeric question. null for a choice question. */
  correctNumber: number | null;
  /** Absolute: an answer within this distance of correctNumber is right. */
  tolerance: number;
  explanation: unknown;
  /** The last day the answer is still right (general awareness). */
  validUntil?: string;
};

export type SeedTest = {
  slug: string;
  title: string;
  durationMinutes: number;
  marksPerCorrect: number;
  marksLostPerWrong: number;
  published: boolean;
  questions: SeedQuestion[];
};

export type SeedPlan =
  | { ok: true; tests: SeedTest[]; notes: string[] }
  | { ok: false; problems: ContentProblem[] };

export type SeedOptions = {
  /** Publish even when questions are not reviewed. For a throw-away dev project. */
  devPublish?: boolean;
  /** Today as YYYY-MM-DD, for valid_until. */
  today: string;
};

// --- finding the questions ---------------------------------------------------

/** Today's date in Nepal (UTC+5:45, no daylight saving), as YYYY-MM-DD. */
export function nepalToday(now: Date = new Date()): string {
  const offset = (5 * 60 + 45) * 60_000;
  return new Date(now.getTime() + offset).toISOString().slice(0, 10);
}

type Found = {
  file: string;
  record: QuestionRecord;
  kind: "single" | "numeric" | "set" | "set-question";
};

function parseJson(text: string): { ok: true; data: unknown } | { ok: false } {
  try {
    return { ok: true, data: JSON.parse(text.replace(/^\uFEFF/, "")) };
  } catch {
    return { ok: false };
  }
}

/** Every valid record by id. A record with problems is left out: content:check reports it. */
function indexRecords(files: ContentFile[]): Map<string, Found[]> {
  const index = new Map<string, Found[]>();
  const add = (id: string, found: Found) =>
    index.set(id, [...(index.get(id) ?? []), found]);

  for (const file of files) {
    const parsed = parseJson(file.text);
    if (!parsed.ok) continue;
    const items: unknown[] = Array.isArray(parsed.data)
      ? parsed.data
      : [parsed.data];
    for (const item of items) {
      const checked = checkQuestionRecord(item);
      if (!checked.ok) continue;
      const record = checked.record;
      if (record.type === "passage_set") {
        add(record.id, { file: file.path, record, kind: "set" });
        for (const question of record.questions) {
          add(question.id, { file: file.path, record, kind: "set-question" });
        }
      } else {
        const kind = record.type === "numeric" ? "numeric" : "single";
        add(record.id, { file: file.path, record, kind });
      }
    }
  }
  return index;
}

// --- one question as the database holds it -----------------------------------

type Piece = Omit<SeedQuestion, "position"> & {
  status: string;
  validUntil?: string;
};

type ChoiceLike = {
  id: string;
  stem: string;
  options: { key: string; text: string }[];
  answer: string;
  explanation: unknown;
};

function pieceOf(
  record: { section: string; status: string; valid_until?: string },
  question: ChoiceLike,
  stem: string,
): Piece {
  return {
    questionId: question.id,
    section: record.section,
    stem,
    options: question.options.map((option) => option.text),
    kind: "choice",
    correct: OPTION_KEYS.findIndex((key) => key === question.answer),
    correctNumber: null,
    tolerance: 0,
    explanation: question.explanation,
    status: record.status,
    validUntil: record.valid_until,
  };
}

/** A numeric question: no options, a number with an absolute tolerance. */
function numericPieceOf(record: NumericQuestion): Piece {
  return {
    questionId: record.id,
    section: record.section,
    stem: record.stem,
    options: [],
    kind: "numeric",
    unit: record.unit,
    correct: null,
    correctNumber: record.answer,
    tolerance: record.tolerance,
    explanation: record.explanation,
    status: record.status,
    validUntil: record.valid_until,
  };
}

/** What the tables cannot hold, or null when the numeric question fits. */
function numericProblem(piece: Piece): string | null {
  const { correctNumber, tolerance, unit } = piece;
  if (correctNumber === null) return null;
  if (!Number.isFinite(correctNumber) || !Number.isFinite(tolerance)) {
    return `${piece.questionId} has an answer or tolerance that is not a finite number`;
  }
  if (
    Math.abs(correctNumber) >= MAX_NUMERIC_SIZE ||
    tolerance >= MAX_NUMERIC_SIZE
  ) {
    return `${piece.questionId} has an answer or tolerance of ${MAX_NUMERIC_SIZE} or more, which the tables cannot store`;
  }
  if (unit !== undefined && unit.length > MAX_UNIT_LENGTH) {
    return `${piece.questionId} has a unit longer than ${MAX_UNIT_LENGTH} characters`;
  }
  return null;
}

/** The table holds one stem, so a passage question carries its passage with it. */
function piecesOfSet(set: PassageSet, only?: string): Piece[] {
  return set.questions
    .filter((question) => only === undefined || question.id === only)
    .map((question) =>
      pieceOf(set, question, `${set.passage}\n\n${question.stem}`),
    );
}

function hasNullCharacter(piece: Piece): boolean {
  return (
    piece.stem.includes("\u0000") ||
    (piece.unit?.includes("\u0000") ?? false) ||
    JSON.stringify(piece.options).includes("\\u0000") ||
    JSON.stringify(piece.explanation).includes("\\u0000")
  );
}

// --- the plan ----------------------------------------------------------------

export function planSeed(
  definitionFiles: ContentFile[],
  contentFiles: ContentFile[],
  options: SeedOptions,
): SeedPlan {
  const problems: ContentProblem[] = [];
  const notes: string[] = [];
  const tests: SeedTest[] = [];
  const slugPlaces = new Map<string, string>();
  const index = indexRecords(contentFiles);

  if (definitionFiles.length === 0) {
    return {
      ok: false,
      problems: [{ path: "(tests)", message: "no test definitions found" }],
    };
  }

  for (const file of definitionFiles) {
    const problem = (message: string) =>
      problems.push({ path: file.path, message });

    const parsed = parseJson(file.text);
    if (!parsed.ok) {
      problem("not valid JSON");
      continue;
    }
    const result = testDefinitionSchema.safeParse(parsed.data);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const where = issue.path.map(String).join(".") || "(file)";
        problem(`${where}: ${issue.message}`);
      }
      continue;
    }
    const definition = result.data;

    const first = slugPlaces.get(definition.slug);
    if (first !== undefined) {
      problem(`slug ${definition.slug} is already used in ${first}`);
      continue;
    }
    slugPlaces.set(definition.slug, file.path);

    const pieces: Piece[] = [];
    const usedBy = new Map<string, string>();
    let broken = false;
    for (const ref of definition.questions) {
      const found = index.get(ref) ?? [];
      if (found.length === 0) {
        problem(`${ref}: no valid record has this id (run content:check)`);
        broken = true;
        continue;
      }
      if (found.length > 1) {
        const places = found.map((entry) => entry.file).join(", ");
        problem(`${ref}: the id is used more than once (${places})`);
        broken = true;
        continue;
      }
      const [entry] = found;
      const record = entry.record;
      let these: Piece[] = [];
      if (record.type === "passage_set") {
        these = piecesOfSet(record, entry.kind === "set" ? undefined : ref);
      } else if (record.type === "numeric") {
        these = [numericPieceOf(record)];
      } else if (record.type === "single_choice") {
        these = [pieceOf(record, record, record.stem)];
      }
      for (const piece of these) {
        const earlier = usedBy.get(piece.questionId);
        const unfit = numericProblem(piece);
        if (earlier !== undefined) {
          problem(
            `${piece.questionId} is listed twice (${earlier} and ${ref})`,
          );
          broken = true;
        } else if (piece.status === "retired") {
          problem(`${piece.questionId} is retired and cannot go into a test`);
          broken = true;
        } else if (unfit !== null) {
          problem(unfit);
          broken = true;
        } else if (hasNullCharacter(piece)) {
          problem(`${piece.questionId} contains a null character`);
          broken = true;
        } else {
          usedBy.set(piece.questionId, ref);
          pieces.push(piece);
        }
      }
    }
    if (pieces.length > MAX_TEST_QUESTIONS) {
      problem(
        `${pieces.length} questions after expanding passage sets, the most a test may have is ${MAX_TEST_QUESTIONS}`,
      );
      broken = true;
    }
    if (broken) continue;

    const unreviewed = pieces.filter((piece) => piece.status !== "published");
    let published = definition.published;
    if (published && unreviewed.length > 0) {
      const count = `${unreviewed.length} of ${pieces.length} questions are not status published`;
      if (options.devPublish) {
        notes.push(`${definition.slug}: DEV ONLY, published although ${count}`);
      } else {
        published = false;
        notes.push(
          `${definition.slug}: left unpublished, ${count} (a reviewer must publish them first, D-018)`,
        );
      }
    }
    if (published && !options.devPublish) {
      const stale = pieces.filter(
        (piece) =>
          piece.validUntil !== undefined && piece.validUntil < options.today,
      );
      if (stale.length > 0) {
        problem(
          `cannot publish: out of date on ${options.today}: ${stale.map((piece) => piece.questionId).join(", ")}`,
        );
        continue;
      }
      // The database keeps no date, so someone has to seed again before it.
      const [first] = pieces.flatMap((piece) => piece.validUntil ?? []).sort();
      if (first !== undefined) {
        notes.push(
          `${definition.slug}: holds questions that expire, the first after ${first}: renew them and seed again, or unpublish the test`,
        );
      }
    }

    tests.push({
      slug: definition.slug,
      title: definition.title,
      durationMinutes: definition.duration_minutes,
      marksPerCorrect: definition.marks_per_correct,
      marksLostPerWrong: definition.marks_lost_per_wrong,
      published,
      questions: pieces.map((piece, position) => ({
        position,
        questionId: piece.questionId,
        section: piece.section,
        stem: piece.stem,
        options: piece.options,
        kind: piece.kind,
        ...(piece.unit === undefined ? {} : { unit: piece.unit }),
        correct: piece.correct,
        correctNumber: piece.correctNumber,
        tolerance: piece.tolerance,
        explanation: piece.explanation,
        ...(piece.validUntil === undefined
          ? {}
          : { validUntil: piece.validUntil }),
      })),
    });
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, tests, notes };
}

/** One line for the screen: "mock-1: 5 questions (verbal 3, logical 2), 90 min, ..." */
export function describeTest(test: SeedTest): string {
  const sections = new Map<string, number>();
  for (const question of test.questions) {
    sections.set(question.section, (sections.get(question.section) ?? 0) + 1);
  }
  const split = [...sections].map(([name, count]) => `${name} ${count}`);
  const marks = `+${test.marksPerCorrect} / -${test.marksLostPerWrong}`;
  const state = test.published ? "published" : "unpublished";
  return `${test.slug}: ${test.questions.length} questions (${split.join(", ")}), ${test.durationMinutes} min, ${marks}, ${state}`;
}

// --- the SQL -----------------------------------------------------------------

/** A text literal. Backslashes stay as they are (standard_conforming_strings is on). */
function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** A SQL number. Only finite numbers get here (planSeed checks them). */
function sqlNumber(value: number): string {
  return String(value);
}

/**
 * One transaction for one test. Run again, it brings the test to what the file
 * says. A test that a student has already started is refused: new questions
 * under an old attempt would change what that attempt means. Use a new slug.
 *
 * A test of four-option questions only is written exactly as before, so it still
 * runs on a database that has the first three migrations. A test with a numeric
 * question needs 20261219000000_numeric_questions.sql and says so up front.
 */
export function seedSql(test: SeedTest): string {
  const slug = literal(test.slug);
  const hasNumeric = test.questions.some((q) => q.kind === "numeric");
  const questionRows = test.questions
    .map((q) => {
      const base = `${q.position}, ${literal(q.questionId)}, ${literal(q.section)}, ${literal(q.stem)}, ${literal(JSON.stringify(q.options))}`;
      return hasNumeric
        ? `  (${base}, ${literal(q.kind)}, ${q.unit === undefined ? "null" : literal(q.unit)})`
        : `  (${base})`;
    })
    .join(",\n");
  const keyRows = test.questions
    .map((q) => {
      const explanation = literal(JSON.stringify(q.explanation));
      return hasNumeric
        ? `  (${q.position}, ${q.correct === null ? "null" : q.correct}, ${q.correctNumber === null ? "null" : sqlNumber(q.correctNumber)}, ${sqlNumber(q.tolerance)}, ${explanation})`
        : `  (${q.position}, ${q.correct}, ${explanation})`;
    })
    .join(",\n");

  const migrationGuard = hasNumeric
    ? `
do $migration$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'test_questions' and column_name = 'kind'
  ) then
    raise exception 'migration_missing: this test has numeric questions, run supabase/migrations/20261219000000_numeric_questions.sql first';
  end if;
end $migration$;
`
    : "";
  const questionColumns = hasNumeric
    ? "test_id, position, question_id, section, stem, options, kind, unit"
    : "test_id, position, question_id, section, stem, options";
  const questionSelect = hasNumeric
    ? "t.id, v.pos, v.question_id, v.section, v.stem, v.options::jsonb, v.kind, v.unit"
    : "t.id, v.pos, v.question_id, v.section, v.stem, v.options::jsonb";
  const questionAliases = hasNumeric
    ? "pos, question_id, section, stem, options, kind, unit"
    : "pos, question_id, section, stem, options";
  const keyColumns = hasNumeric
    ? "test_id, position, correct, correct_number, tolerance, explanation"
    : "test_id, position, correct, explanation";
  const keySelect = hasNumeric
    ? "t.id, v.pos, v.correct::smallint, v.correct_number::numeric, v.tolerance::numeric, v.explanation::jsonb"
    : "t.id, v.pos, v.correct::smallint, v.explanation::jsonb";
  const keyAliases = hasNumeric
    ? "pos, correct, correct_number, tolerance, explanation"
    : "pos, correct, explanation";

  // Only a test with dated questions needs the column, so others run as before.
  const dated = test.questions.filter((q) => q.validUntil !== undefined);
  const expiryRows = dated
    .map((q) => `  (${q.position}, ${literal(q.validUntil ?? "")})`)
    .join(",\n");
  const expiryGuard =
    dated.length === 0
      ? ""
      : `
do $expiry$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'test_questions' and column_name = 'valid_until'
  ) then
    raise exception 'migration_missing: this test has dated questions, run supabase/migrations/20261224000000_question_expiry.sql first';
  end if;
end $expiry$;
`;
  const expiryUpdate =
    dated.length === 0
      ? ""
      : `
update public.test_questions q set valid_until = v.valid_until::date
from public.tests t,
  (values
${expiryRows}
  ) as v(pos, valid_until)
where t.slug = ${slug} and q.test_id = t.id and q.position = v.pos;
`;

  return `-- Seed for test ${test.slug}: ${test.questions.length} questions, ${test.published ? "published" : "NOT published"}.
-- Made by npm run content:seed. Safe to run again until a student starts the test.
begin;
${migrationGuard}${expiryGuard}
do $guard$
begin
  if exists (
    select 1 from public.attempts a join public.tests t on t.id = a.test_id
    where t.slug = ${slug}
  ) then
    raise exception 'test_has_attempts: ${test.slug} was already started by a student, seed a new slug instead';
  end if;
end $guard$;

insert into public.tests (slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
values (${slug}, ${literal(test.title)}, ${test.durationMinutes}, ${test.marksPerCorrect}, ${test.marksLostPerWrong}, ${test.published})
on conflict (slug) do update set
  title = excluded.title,
  duration_minutes = excluded.duration_minutes,
  marks_per_correct = excluded.marks_per_correct,
  marks_lost_per_wrong = excluded.marks_lost_per_wrong,
  published = excluded.published;

-- the keys go with the questions (on delete cascade)
delete from public.test_questions
  where test_id = (select id from public.tests where slug = ${slug});

insert into public.test_questions (${questionColumns})
select ${questionSelect}
from public.tests t,
  (values
${questionRows}
  ) as v(${questionAliases})
where t.slug = ${slug};
${expiryUpdate}
insert into public.answer_keys (${keyColumns})
select ${keySelect}
from public.tests t,
  (values
${keyRows}
  ) as v(${keyAliases})
where t.slug = ${slug};

commit;
`;
}
