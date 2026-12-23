// Turns a built mock (lib/mock-build.ts) into a test definition that
// content:seed can load (T-033). The result is always unpublished: a person
// reads the paper first and publishes it (D-018).
import type { MockFormat } from "./exam-settings";
import type { MockBuild } from "./mock-build";
import type { QuestionRecord } from "./question-schema";
import { testDefinitionSchema, type TestDefinition } from "./test-seed";

export type MockDefinition =
  { ok: true; definition: TestDefinition } | { ok: false; problems: string[] };

export function mockDefinition(
  build: MockBuild,
  format: MockFormat,
  names: { slug: string; title: string },
): MockDefinition {
  const short = build.sections
    .filter((section) => section.missing > 0)
    .map((section) => `${section.id} is short by ${section.missing}`);
  if (short.length > 0) return { ok: false, problems: short };

  const parsed = testDefinitionSchema.safeParse({
    slug: names.slug,
    title: names.title,
    duration_minutes: format.durationMinutes,
    marks_per_correct: format.marksPerCorrect,
    marks_lost_per_wrong: format.marksLostPerWrong,
    published: false,
    questions: build.sections.flatMap((section) => section.recordIds),
  });
  if (parsed.success) return { ok: true, definition: parsed.data };
  return {
    ok: false,
    problems: parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    ),
  };
}

/** docs/CONTENT.md section 6: two mocks share at most this part of their questions. */
export const MAX_SHARED_SHARE = 0.2;

/**
 * The part of a new mock's questions that another test already uses. A test
 * may name a whole passage set or its questions one by one, so both sides are
 * first opened up into question ids (`sets`: set id to its question ids).
 */
export function sharedShare(
  questions: readonly string[],
  other: readonly string[],
  sets: ReadonlyMap<string, readonly string[]>,
): number {
  const open = (ids: readonly string[]) =>
    ids.flatMap((id) => sets.get(id) ?? [id]);
  const mine = open(questions);
  const used = new Set(open(other));
  const shared = mine.filter((id) => used.has(id)).length;
  return mine.length === 0 ? 0 : shared / mine.length;
}

/**
 * One line per section with its difficulty and topic counts, so the person
 * who reads the paper can judge the mix (docs/CONTENT.md section 6).
 */
export function mixLines(
  build: MockBuild,
  pool: readonly QuestionRecord[],
): string[] {
  const byId = new Map(pool.map((record) => [record.id, record]));
  const tally = (counts: Map<string | number, number>, key: string | number) =>
    counts.set(key, (counts.get(key) ?? 0) + 1);

  return build.sections.map((section) => {
    const levels = new Map<string | number, number>();
    const topics = new Map<string | number, number>();
    for (const id of section.recordIds) {
      const record = byId.get(id);
      if (!record) continue;
      const questions =
        record.type === "passage_set" ? record.questions : [record];
      for (const question of questions) {
        tally(levels, question.difficulty);
        tally(topics, record.topic);
      }
    }
    const list = (counts: Map<string | number, number>) =>
      [...counts]
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([key, count]) => `${key}: ${count}`)
        .join(", ");
    return `${section.id} | difficulty ${list(levels)} | topics ${list(topics)}`;
  });
}
