// Builds one mock from the exam format and a pool of question records
// (T-033). Only published, still valid records are used. A passage set stays
// whole. A section that cannot be filled is reported, never padded.
import type { MockFormat } from "./exam-settings";
import type { QuestionRecord } from "./question-schema";

export type MockSection = {
  id: string;
  recordIds: string[];
  questions: number;
  /** How many questions the pool could not supply. */
  missing: number;
};

export type MockBuild = { complete: boolean; sections: MockSection[] };

/** A small seeded random source (mulberry32), so a mock can be rebuilt. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const sizeOf = (record: QuestionRecord) =>
  record.type === "passage_set" ? record.questions.length : 1;

/**
 * Records from `order`, up to `target` questions. Taking them as they come is
 * enough for single questions; a passage set can leave a gap that another
 * choice would fill, so then the fullest combination is taken instead.
 */
function choose(
  order: readonly QuestionRecord[],
  target: number,
): QuestionRecord[] {
  const taken: QuestionRecord[] = [];
  let filled = 0;
  for (const record of order) {
    if (filled + sizeOf(record) > target) continue;
    taken.push(record);
    filled += sizeOf(record);
  }
  if (filled === target) return taken;

  // reach.get(n): records adding up to exactly n questions, earliest first.
  const reach = new Map<number, QuestionRecord[]>([[0, []]]);
  for (const record of order) {
    for (const [sum, records] of [...reach]) {
      const next = sum + sizeOf(record);
      if (next <= target && !reach.has(next)) {
        reach.set(next, [...records, record]);
      }
    }
  }
  const fullest = Math.max(...reach.keys());
  return fullest > filled ? (reach.get(fullest) as QuestionRecord[]) : taken;
}

/**
 * `today` is YYYY-MM-DD. The same pool, seed and day give the same mock.
 */
export function buildMock(
  format: MockFormat,
  pool: readonly QuestionRecord[],
  seed: number,
  today: string,
): MockBuild {
  const random = randomFrom(seed);
  const usable = [...pool]
    .filter(
      (record) =>
        record.status === "published" &&
        (record.valid_until === undefined || record.valid_until >= today),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const used = new Set<string>();

  const sections = format.sections.map((section) => {
    const candidates = usable.filter((record) => record.section === section.id);
    const order: QuestionRecord[] = [];
    for (const record of shuffled(candidates, random)) {
      if (used.has(record.id)) continue;
      used.add(record.id);
      order.push(record);
    }
    const taken = choose(order, section.questions);
    const recordIds = taken.map((record) => record.id);
    const questions = taken.reduce((sum, record) => sum + sizeOf(record), 0);

    return {
      id: section.id,
      recordIds,
      questions,
      missing: section.questions - questions,
    };
  });

  return {
    complete: sections.every((section) => section.missing === 0),
    sections,
  };
}
