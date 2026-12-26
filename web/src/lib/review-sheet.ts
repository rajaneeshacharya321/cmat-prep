import { createHash } from "node:crypto";
import type { ContentFile } from "./content-check";
import { checkContentStyle } from "./content-style";
import { checkQuestionRecord, type QuestionRecord } from "./question-schema";

/**
 * Blind-solve and reviewer sheets (docs/CONTENT.md section 3, steps 3 and 4).
 * A sheet is Markdown with one "## QA-0001" block per question. The solver or
 * reviewer fills in the lines that end with a colon.
 */

export type ReviewQuestion = {
  id: string;
  /** The record that holds it: the id itself, or the passage set's id. */
  recordId: string;
  file: string;
  section: string;
  status: string;
  author: string;
  reviewer: string | null;
  passage?: string;
  stem: string;
  options?: { key: string; text: string }[];
  unit?: string;
  answer: string | number;
  tolerance?: number;
  explanation: {
    answer_line: string;
    method: string[];
    why_not?: Record<string, string>;
    shortcut?: string;
    trap?: string;
  };
  source_url?: string;
  topic: string;
  difficulty: number;
  seconds: number;
  valid_until?: string;
  /** Changes when anything a reviewer judges changes. */
  print: string;
};

function printOf(parts: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(parts))
    .digest("hex")
    .slice(0, 10);
}

function questionsOf(record: QuestionRecord, file: string): ReviewQuestion[] {
  const inner =
    record.type === "passage_set" ? record.questions : [record as never];
  return (inner as Extract<QuestionRecord, { type: "single_choice" }>[]).map(
    (question) => {
      const shown = {
        passage: record.type === "passage_set" ? record.passage : undefined,
        stem: question.stem,
        options: question.options,
        unit: record.type === "numeric" ? record.unit : undefined,
        answer: question.answer,
        tolerance: record.type === "numeric" ? record.tolerance : undefined,
        explanation: question.explanation,
        source_url: record.source_url,
        section: record.section,
        topic: record.topic,
        difficulty: question.difficulty,
        seconds: question.target_time_sec,
        valid_until: record.valid_until,
      };
      return {
        ...shown,
        id: question.id,
        recordId: record.id,
        file,
        status: record.status,
        author: record.author,
        reviewer: record.reviewer,
        print: printOf(shown),
      };
    },
  );
}

/** Every question in the files that pass the schema, in id order. */
export function reviewQuestions(files: ContentFile[]): ReviewQuestion[] {
  return files
    .flatMap((file) => {
      let data: unknown;
      try {
        data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
      } catch {
        return [];
      }
      return (Array.isArray(data) ? data : [data]).flatMap((item) => {
        const result = checkQuestionRecord(item);
        return result.ok ? questionsOf(result.record, file.path) : [];
      });
    })
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}

function shownPart(question: ReviewQuestion): string[] {
  const lines = [`## ${question.id}`, `<!-- ${question.print} -->`, ""];
  if (question.passage) {
    // Quoted, so a passage line can never read as a heading or an answer.
    lines.push(...question.passage.split("\n").map((l) => `> ${l}`), "");
  }
  lines.push(question.stem, "");
  if (question.options) {
    lines.push(
      ...question.options.map(({ key, text }) => `- ${key}) ${text}`),
      "",
    );
  } else if (question.unit) {
    lines.push(`(Give the number in: ${question.unit})`, "");
  }
  return lines;
}

export function blindSheet(questions: ReviewQuestion[]): string {
  const lines = [
    "# Blind solve",
    "",
    "Solve each question without opening the question files. Write the letter (or the number) after `Answer:`. Leave it empty if you cannot decide.",
    "",
  ];
  for (const question of questions) {
    lines.push(...shownPart(question), "Answer:", "");
  }
  return lines.join("\n");
}

export function expertSheet(questions: ReviewQuestion[]): string {
  const lines = [
    "# Expert review",
    "",
    "For each question check: the key is correct, only one answer is best, the difficulty is fair and the explanation is right. Write `ok` or `fix` after `Verdict:`, and what is wrong after `Note:`. Leave the verdict empty to skip.",
    "",
  ];
  for (const question of questions) {
    const { explanation } = question;
    const facts = [
      question.section,
      question.topic,
      `difficulty ${question.difficulty} of 5`,
      `target ${question.seconds} s`,
      ...(question.valid_until ? [`valid until ${question.valid_until}`] : []),
    ];
    lines.push(
      ...shownPart(question),
      `_${facts.join(", ")}_`,
      "",
      `**Key: ${question.answer}**. ${explanation.answer_line}`,
      "",
      ...explanation.method.map((step, i) => `${i + 1}. ${step}`),
      "",
      ...Object.entries(explanation.why_not ?? {}).map(
        ([key, why]) => `- Why not ${key}: ${why}`,
      ),
    );
    if (explanation.shortcut) lines.push(`- Shortcut: ${explanation.shortcut}`);
    if (explanation.trap) lines.push(`- Trap: ${explanation.trap}`);
    if (question.source_url) lines.push(`- Source: ${question.source_url}`);
    lines.push("", "Verdict:", "Note:", "");
  }
  return lines.join("\n");
}

export type FilledBlock = {
  id: string;
  print: string;
  value: string;
  /** What a reviewer wrote after "Note:", to the end of the block. */
  note?: string;
};

/** The value after "Answer:" or "Verdict:" in each block of a filled sheet. */
export function readSheet(
  text: string,
  field: "Answer" | "Verdict",
): FilledBlock[] {
  const line = new RegExp(`^[ \\t]*\\**${field}\\**[ \\t]*:(.*)$`, "im");
  return text
    .replace(/\r\n?/g, "\n")
    .split(/^(?=## )/m)
    .flatMap((block) => {
      const id = /^## (QA-\d{4,})\s*$/m.exec(block)?.[1];
      if (!id) return [];
      const note =
        field === "Verdict"
          ? /^[ \t]*\**Note\**[ \t]*:([\s\S]*)/im
              .exec(block)?.[1]
              .replace(/\s+/g, " ")
              .replace(/^\*+/, "")
              .trim()
          : undefined;
      return [
        {
          id,
          print: /<!-- ([0-9a-f]{10}) -->/.exec(block)?.[1] ?? "",
          value: (line.exec(block)?.[1] ?? "").replace(/\*/g, "").trim(),
          ...(note ? { note } : {}),
        },
      ];
    });
}

/** "OK.", "Ok !" and "ok" are one verdict. */
function verdictOf(value: string): string {
  return value.toLowerCase().replace(/[\s.!,;]+$/, "");
}

/** Why a record's questions were not all passed, with the reviewer's notes. */
function notOk(
  inside: ReviewQuestion[],
  verdicts: Map<string, string>,
  notes: Map<string, string>,
): string | null {
  const reasons = inside.flatMap(({ id }) => {
    const verdict = verdicts.get(id);
    if (verdict === "ok") return [];
    const note = notes.has(id) ? `: ${notes.get(id)}` : "";
    if (verdict === "fix") return [`${id} needs a fix${note}`];
    if (verdict === undefined) return [`${id} has no verdict${note}`];
    return [`${id} says "${verdict}", write ok or fix${note}`];
  });
  return reasons.length > 0 ? reasons.join("; ") : null;
}

export type Score = {
  matched: string[];
  mismatched: { id: string; given: string; key: string }[];
  blank: string[];
  /** Not in the files, changed since the sheet was made, or listed twice. */
  stale: string[];
};

function matches(question: ReviewQuestion, given: string): boolean {
  if (question.options) {
    return given.replace(/[).]$/, "").toUpperCase() === question.answer;
  }
  const value = Number(given.replace(/,/g, ""));
  const off = Math.abs(value - (question.answer as number));
  // 1e-9 covers 0.1 + 0.2 style rounding.
  return off <= (question.tolerance ?? 0) + 1e-9;
}

/** Splits the filled blocks into those that still fit a question and the rest. */
function pair(questions: ReviewQuestion[], blocks: FilledBlock[]) {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const { id } of blocks) (seen.has(id) ? twice : seen).add(id);

  const fit: { question: ReviewQuestion; value: string }[] = [];
  const stale = new Set<string>();
  for (const { id, print, value } of blocks) {
    const question = byId.get(id);
    if (!question || question.print !== print || twice.has(id)) stale.add(id);
    else fit.push({ question, value });
  }
  return { fit, stale: [...stale] };
}

export function scoreBlind(
  questions: ReviewQuestion[],
  blocks: FilledBlock[],
): Score {
  const { fit, stale } = pair(questions, blocks);
  const score: Score = { matched: [], mismatched: [], blank: [], stale };
  for (const { question, value } of fit) {
    if (!value) score.blank.push(question.id);
    else if (matches(question, value)) score.matched.push(question.id);
    else {
      const key = String(question.answer);
      score.mismatched.push({ id: question.id, given: value, key });
    }
  }
  return score;
}

const AI_NAME =
  /\b(ai|agent|assistant|claude|chatgpt|gpt|gemini|codex|copilot|llm|bot)\b|claude|gpt|rajaneesh-\d|sonnet|opus|haiku/i;

export type Held = { id: string; reason: string };

export type Applied = {
  /** New text for each file that changes. */
  files: ContentFile[];
  reviewed: string[];
  /** Why a record that was asked to move did not. */
  held: Held[];
};

const STALE = "changed since the sheet was made, unknown, or listed twice";

/**
 * Rewrites the records named in `ready` with the new fields. A record that the
 * schema then rejects stays as it was.
 */
function change(
  files: ContentFile[],
  ready: Set<string>,
  fields: Record<string, unknown>,
  held: Held[],
): Applied {
  const changed: ContentFile[] = [];
  const reviewed: string[] = [];
  for (const file of files) {
    let data: unknown;
    try {
      data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
    } catch {
      continue;
    }
    let moved = false;
    for (const item of Array.isArray(data) ? data : [data]) {
      const record = item as Record<string, unknown> | null;
      if (!record || !ready.has(record.id as string)) continue;
      const next = { ...record, ...fields };
      const result = checkQuestionRecord(next);
      if (!result.ok) {
        held.push({ id: record.id as string, reason: result.problems[0] });
        continue;
      }
      Object.assign(record, next);
      reviewed.push(record.id as string);
      moved = true;
    }
    if (moved) {
      const text = `${JSON.stringify(data, null, 2)}\n`;
      changed.push({ path: file.path, text });
    }
  }
  return { files: changed, reviewed, held };
}

/** Why a record cannot be moved on from `status`, or null when it can. */
function notAt(inside: ReviewQuestion[], status: string): string | null {
  if (inside.length > new Set(inside.map((q) => q.id)).size) {
    return "the id is used twice (run content:check)";
  }
  return inside[0].status === status
    ? null
    : `status is ${inside[0].status}, not ${status}`;
}

/**
 * Records a named human's verdicts. A record moves from blind_solved to
 * expert_reviewed only when every question in it says ok.
 */
export function applyReview(
  files: ContentFile[],
  blocks: FilledBlock[],
  reviewer: string,
  date: string,
): Applied {
  const name = reviewer.trim();
  if (!name || AI_NAME.test(name)) {
    throw new Error("the reviewer must be a named human (D-018)");
  }
  const questions = reviewQuestions(files);
  // A block left empty was skipped, so there is nothing to say about it.
  // A note without a verdict is still passed on.
  const filled = blocks.filter(({ value, note }) => value || note);
  const { fit, stale } = pair(questions, filled);
  const verdicts = new Map(
    fit.flatMap(({ question, value }) =>
      value ? [[question.id, verdictOf(value)]] : [],
    ),
  );
  const notes = new Map(
    filled.flatMap(({ id, note }) => (note ? [[id, note]] : [])),
  );
  const held = stale.map((id) => ({ id, reason: STALE }));

  const ready = new Set<string>();
  for (const recordId of new Set(
    fit.map(({ question }) => question.recordId),
  )) {
    const inside = questions.filter((q) => q.recordId === recordId);
    const reason =
      notAt(inside, "blind_solved") ?? notOk(inside, verdicts, notes);
    if (reason) held.push({ id: recordId, reason });
    else ready.add(recordId);
  }

  const fields = {
    status: "expert_reviewed",
    reviewer: name,
    reviewed_on: date,
  };
  return change(files, ready, fields, held);
}

/**
 * Records a blind solve: a self_checked record whose questions were all
 * answered with the key becomes blind_solved. Its author cannot be the solver.
 */
export function applyBlind(
  files: ContentFile[],
  blocks: FilledBlock[],
  solver: string,
): Applied {
  const name = solver.trim().toLowerCase();
  if (!name) throw new Error("say who solved the sheet");
  const questions = reviewQuestions(files);
  const answered = blocks.filter(({ value }) => value);
  const { matched, stale } = scoreBlind(questions, answered);
  const right = new Set(matched);
  const held = stale.map((id) => ({ id, reason: STALE }));
  const authors = authorsOf(files);

  const ids = new Set(answered.map(({ id }) => id));
  const records = new Set(
    questions
      .filter((q) => ids.has(q.id) && !stale.includes(q.id))
      .map((q) => q.recordId),
  );
  const ready = new Set<string>();
  for (const recordId of records) {
    const inside = questions.filter((q) => q.recordId === recordId);
    const reason =
      notAt(inside, "self_checked") ??
      (authors.get(recordId)?.trim().toLowerCase() === name
        ? "the author cannot blind solve their own question"
        : inside.every((q) => right.has(q.id))
          ? null
          : "not every question in it matched the key");
    if (reason) held.push({ id: recordId, reason });
    else ready.add(recordId);
  }
  return change(files, ready, { status: "blind_solved" }, held);
}

/** Every valid record with the file it is in. */
function recordsOf(files: ContentFile[]) {
  return files.flatMap((file) => {
    let data: unknown;
    try {
      data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
    } catch {
      return [];
    }
    return (Array.isArray(data) ? data : [data]).flatMap((item) => {
      const result = checkQuestionRecord(item);
      return result.ok ? [result.record] : [];
    });
  });
}

function authorsOf(files: ContentFile[]): Map<string, string> {
  return new Map(recordsOf(files).map((r) => [r.id, r.author]));
}

/**
 * Publishes expert_reviewed records (pipeline step 6). "all" means every one of
 * them. A record past its date or with a style warning is held.
 */
export function publish(
  files: ContentFile[],
  ids: string[] | "all",
  today: string,
): Applied {
  const questions = reviewQuestions(files);
  const records = recordsOf(files);
  const held: Held[] = [];
  const wanted = new Set<string>();
  if (ids === "all") {
    for (const record of records) {
      if (record.status === "expert_reviewed") wanted.add(record.id);
    }
  } else {
    for (const id of ids) {
      // The id of a question inside a passage set stands for the set.
      const found = questions.find((q) => q.id === id || q.recordId === id);
      if (found) wanted.add(found.recordId);
      else held.push({ id, reason: "no valid record has this id" });
    }
  }

  const ready = new Set<string>();
  for (const recordId of wanted) {
    const inside = questions.filter((q) => q.recordId === recordId);
    const record = records.find((r) => r.id === recordId)!;
    const text = JSON.stringify(record);
    const [warning] = checkContentStyle([{ path: recordId, text }]);
    const reason =
      notAt(inside, "expert_reviewed") ??
      (record.valid_until !== undefined && record.valid_until < today
        ? `out of date since ${record.valid_until}`
        : warning
          ? `style: ${warning.message}`
          : null);
    if (reason) held.push({ id: recordId, reason });
    else ready.add(recordId);
  }
  return change(files, ready, { status: "published" }, held);
}
