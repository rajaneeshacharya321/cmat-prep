import type { ContentFile } from "./content-check";
import {
  checkQuestionRecord,
  QUESTION_LANGUAGES,
  QUESTION_SECTIONS,
  QUESTION_STATUSES,
  SOURCE_KINDS,
} from "./question-schema";

/**
 * The content stats report (T-032): what is in content/, counted by question.
 * A passage set counts as one record and as one question for each question in
 * it. A record that fails the schema is skipped here, but its ids still count
 * as taken: `content:check` says why it fails.
 */

type Section = (typeof QUESTION_SECTIONS)[number];
type Status = (typeof QUESTION_STATUSES)[number];
type SourceKind = (typeof SOURCE_KINDS)[number];
type Language = (typeof QUESTION_LANGUAGES)[number];

const DIFFICULTIES = ["1", "2", "3", "4", "5"] as const;
type Difficulty = (typeof DIFFICULTIES)[number];

export type TopicCount = {
  section: Section;
  topic: string;
  questions: number;
};
export type ExpiredItem = { id: string; path: string; validUntil: string };

export type ContentStats = {
  /** The day the report was made, as YYYY-MM-DD. */
  asOf: string;
  files: number;
  /** Records that pass the schema. A passage set is one record. */
  records: number;
  /** Questions in those records. A passage set counts each of its questions. */
  questions: number;
  passageSets: number;
  /** Records (or whole files that are not JSON) left out because they fail. */
  skipped: number;
  /** Questions by the first folder under content/. */
  byFolder: Record<string, number>;
  bySection: Record<Section, number>;
  byStatus: Record<Status, number>;
  sectionStatus: Record<Section, Record<Status, number>>;
  bySource: Record<SourceKind, number>;
  byLanguage: Record<Language, number>;
  byDifficulty: Record<Difficulty, number>;
  byType: { singleChoice: number; numeric: number; passageQuestions: number };
  topics: TopicCount[];
  /** Questions whose record is expert_reviewed or published (a named human). */
  reviewed: number;
  /** Records past their valid_until date that are not retired. */
  expired: ExpiredItem[];
  /** Records not retired whose date is today or in the next 90 days. */
  expiring: ExpiredItem[];
  /** The first ids nobody has used, for the author to write into a sheet. */
  nextIds: { question: string; set: string };
};

function zeroed<Key extends string>(keys: readonly Key[]): Record<Key, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<Key, number>;
}

function readItems(
  file: ContentFile,
): { items: unknown[]; isList: boolean } | null {
  try {
    const data: unknown = JSON.parse(file.text.replace(/^\uFEFF/, ""));
    return Array.isArray(data)
      ? { items: data, isList: true }
      : { items: [data], isList: false };
  } catch {
    return null;
  }
}

/** Every id written in an item, even one that fails the schema. */
function idsIn(item: unknown): string[] {
  if (typeof item !== "object" || item === null) return [];
  const { id, questions } = item as { id?: unknown; questions?: unknown };
  const inside = Array.isArray(questions) ? questions.flatMap(idsIn) : [];
  return typeof id === "string" ? [id, ...inside] : inside;
}

function nextId(prefix: "QA" | "QS", highest: number): string {
  return `${prefix}-${String(highest + 1).padStart(4, "0")}`;
}

/** Counts what is in the files. today is YYYY-MM-DD, for valid_until. */
export function computeContentStats(
  files: ContentFile[],
  today: string,
): ContentStats {
  const stats: ContentStats = {
    asOf: today,
    files: files.length,
    records: 0,
    questions: 0,
    passageSets: 0,
    skipped: 0,
    byFolder: {},
    bySection: zeroed(QUESTION_SECTIONS),
    byStatus: zeroed(QUESTION_STATUSES),
    sectionStatus: Object.fromEntries(
      QUESTION_SECTIONS.map((section) => [section, zeroed(QUESTION_STATUSES)]),
    ) as Record<Section, Record<Status, number>>,
    bySource: zeroed(SOURCE_KINDS),
    byLanguage: zeroed(QUESTION_LANGUAGES),
    byDifficulty: zeroed(DIFFICULTIES),
    byType: { singleChoice: 0, numeric: 0, passageQuestions: 0 },
    topics: [],
    reviewed: 0,
    expired: [],
    expiring: [],
    nextIds: { question: "", set: "" },
  };
  const soon = new Date(Date.parse(today) + 90 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const topicCounts = new Map<string, TopicCount>();
  let highestQuestion = 0;
  let highestSet = 0;

  for (const file of files) {
    const read = readItems(file);
    if (read === null) {
      // Its ids are still in use: read them from the text.
      for (const match of file.text.matchAll(/"id"\s*:\s*"(QA|QS)-(\d+)"/g)) {
        const number = Number(match[2]);
        if (match[1] === "QA")
          highestQuestion = Math.max(highestQuestion, number);
        else highestSet = Math.max(highestSet, number);
      }
      stats.skipped += 1;
      continue;
    }
    const slash = file.path.indexOf("/");
    const folder = slash === -1 ? "(top level)" : file.path.slice(0, slash);

    for (const [index, item] of read.items.entries()) {
      for (const id of idsIn(item)) {
        const match = /^(QA|QS)-(\d+)$/.exec(id);
        if (match === null) continue;
        const number = Number(match[2]);
        if (match[1] === "QA")
          highestQuestion = Math.max(highestQuestion, number);
        else highestSet = Math.max(highestSet, number);
      }

      const result = checkQuestionRecord(item);
      if (!result.ok) {
        stats.skipped += 1;
        continue;
      }
      const record = result.record;
      const place = read.isList ? `${file.path} [${index}]` : file.path;
      const difficulties =
        record.type === "passage_set"
          ? record.questions.map((question) => question.difficulty)
          : [record.difficulty];
      const count = difficulties.length;

      stats.records += 1;
      stats.questions += count;
      if (record.type === "passage_set") {
        stats.passageSets += 1;
        stats.byType.passageQuestions += count;
      } else if (record.type === "numeric") {
        stats.byType.numeric += 1;
      } else {
        stats.byType.singleChoice += 1;
      }
      stats.bySection[record.section] += count;
      stats.byStatus[record.status] += count;
      stats.sectionStatus[record.section][record.status] += count;
      stats.bySource[record.source.kind] += count;
      stats.byLanguage[record.language] += count;
      stats.byFolder[folder] = (stats.byFolder[folder] ?? 0) + count;
      for (const difficulty of difficulties) {
        stats.byDifficulty[String(difficulty) as Difficulty] += 1;
      }
      if (
        record.status === "expert_reviewed" ||
        record.status === "published"
      ) {
        stats.reviewed += count;
      }

      const topic = record.topic.trim();
      const key = `${record.section}\u0000${topic}`;
      const seen = topicCounts.get(key);
      if (seen === undefined) {
        topicCounts.set(key, {
          section: record.section,
          topic,
          questions: count,
        });
      } else {
        seen.questions += count;
      }

      const until = record.valid_until;
      if (until !== undefined && until <= soon && record.status !== "retired") {
        const list = until < today ? stats.expired : stats.expiring;
        list.push({ id: record.id, path: place, validUntil: until });
      }
    }
  }

  stats.topics = [...topicCounts.values()].sort(
    (a, b) =>
      QUESTION_SECTIONS.indexOf(a.section) -
        QUESTION_SECTIONS.indexOf(b.section) ||
      b.questions - a.questions ||
      a.topic.localeCompare(b.topic),
  );
  for (const list of [stats.expired, stats.expiring]) {
    list.sort((a, b) => a.validUntil.localeCompare(b.validUntil));
  }
  stats.nextIds = {
    question: nextId("QA", highestQuestion),
    set: nextId("QS", highestSet),
  };
  return stats;
}

/** Rows of cells as aligned text: the first column left, the rest right. */
function table(rows: string[][]): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  );
  return rows.map((row) =>
    row
      .map((cell, column) =>
        column === 0
          ? cell.padEnd(widths[column] ?? 0)
          : cell.padStart(widths[column] ?? 0),
      )
      .join("  ")
      .trimEnd(),
  );
}

function counts(values: Record<string, number>): string {
  return Object.entries(values)
    .map(([name, number]) => `${name} ${number}`)
    .join(", ");
}

/** The report as plain text for the terminal. */
export function formatContentStats(stats: ContentStats): string {
  const lines: string[] = [
    `content:stats (${stats.asOf})`,
    `${stats.files} files, ${stats.records} records, ${stats.questions} questions (${stats.passageSets} passage sets)`,
  ];
  if (stats.skipped > 0) {
    lines.push(
      `${stats.skipped} records or files skipped because they fail the checks: run npm run content:check to see why`,
    );
  }
  if (Object.keys(stats.byFolder).length > 0) {
    const folders = Object.fromEntries(
      Object.entries(stats.byFolder).sort(([a], [b]) => a.localeCompare(b)),
    );
    lines.push(`Where: ${counts(folders)}`);
  }

  lines.push("", "Questions by status and section");
  lines.push(
    ...table([
      ["status", ...QUESTION_SECTIONS, "total"],
      ...QUESTION_STATUSES.map((status) => [
        status,
        ...QUESTION_SECTIONS.map((section) =>
          String(stats.sectionStatus[section][status]),
        ),
        String(stats.byStatus[status]),
      ]),
      [
        "total",
        ...QUESTION_SECTIONS.map((section) => String(stats.bySection[section])),
        String(stats.questions),
      ],
    ]),
  );

  const share =
    stats.questions === 0
      ? ""
      : ` (${Math.floor((100 * stats.reviewed) / stats.questions)}%)`;
  lines.push(
    "",
    `Checked by a named human (expert_reviewed or published): ${stats.reviewed} of ${stats.questions} questions${share}`,
    `Difficulty, level 1 to 5: ${DIFFICULTIES.map((level) => stats.byDifficulty[level]).join(", ")}`,
    `Type: single choice ${stats.byType.singleChoice}, numeric ${stats.byType.numeric}, passage ${stats.byType.passageQuestions}`,
    `Source: ${counts(stats.bySource)}`,
    `Language: ${counts(stats.byLanguage)}`,
  );

  lines.push("", "Questions by topic");
  if (stats.topics.length === 0) lines.push("  (none yet)");
  for (const section of QUESTION_SECTIONS) {
    const topics = stats.topics.filter((topic) => topic.section === section);
    if (topics.length === 0) continue;
    lines.push(
      `  ${section}`,
      ...table(
        topics.map((topic) => [`    ${topic.topic}`, String(topic.questions)]),
      ),
    );
  }

  if (stats.expired.length > 0) {
    lines.push(
      "",
      `Past valid_until (${stats.expired.length}), hide or renew:`,
    );
    for (const item of stats.expired) {
      lines.push(
        `  ${item.id} in ${item.path}: valid until ${item.validUntil}`,
      );
    }
  }

  if (stats.expiring.length > 0) {
    lines.push("", `Expiring within 90 days (${stats.expiring.length}):`);
    for (const item of stats.expiring) {
      lines.push(
        `  ${item.id} in ${item.path}: valid until ${item.validUntil}`,
      );
    }
  }

  lines.push(
    "",
    `Next free ids: ${stats.nextIds.question} (question), ${stats.nextIds.set} (passage set)`,
  );
  return lines.join("\n");
}
