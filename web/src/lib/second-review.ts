import type { FilledBlock, ReviewQuestion } from "./review-sheet";

export type SecondReviewResult = "pass" | "fix" | "drop";

export type SecondReviewEntry = {
  id: string;
  print: string;
  reviewer: string;
  reviewed_on: string;
  result: SecondReviewResult;
  note?: string;
};

export type SecondReviewHeld = { id: string; reason: string };

export type SecondReviewApplied = {
  entries: SecondReviewEntry[];
  reviewed: string[];
  held: SecondReviewHeld[];
};

export type SecondReviewSummary = {
  published: number;
  passed: number;
  gaps: string[];
  stale: string[];
  complete: boolean;
};

const AI_NAME =
  /\b(ai|agent|assistant|claude|chatgpt|gpt|gemini|codex|copilot|llm|bot)\b|claude|gpt|rajaneesh\d+(?:[._-]\d+)?|sonnet|opus|haiku/i;

function realDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function humanName(value: string): string {
  const name = value.trim();
  if (!name || AI_NAME.test(name)) {
    throw new Error("the second reviewer must be a named human");
  }
  return name;
}

function shown(question: ReviewQuestion): string[] {
  const lines = [`## ${question.id}`, `<!-- ${question.print} -->`, ""];
  if (question.passage) {
    lines.push(...question.passage.split("\n").map((line) => `> ${line}`), "");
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
  lines.push(
    `_${question.section}, ${question.topic}, difficulty ${question.difficulty} of 5, target ${question.seconds} s_`,
    "",
    `**Key: ${question.answer}**. ${question.explanation.answer_line}`,
    "",
    ...question.explanation.method.map(
      (step, index) => `${index + 1}. ${step}`,
    ),
    "",
    ...Object.entries(question.explanation.why_not ?? {}).map(
      ([key, why]) => `- Why not ${key}: ${why}`,
    ),
  );
  if (question.explanation.shortcut)
    lines.push(`- Shortcut: ${question.explanation.shortcut}`);
  if (question.explanation.trap)
    lines.push(`- Trap: ${question.explanation.trap}`);
  if (question.source_url) lines.push(`- Source: ${question.source_url}`);
  if (question.valid_until)
    lines.push(`- Valid until: ${question.valid_until}`);
  lines.push(
    `- Author: ${question.author}`,
    `- First expert reviewer: ${question.reviewer ?? "not recorded"}`,
    "",
    "Verdict:",
    "Note:",
    "",
  );
  return lines;
}

/** A second-review sheet shows only published questions, including their keys. */
export function secondReviewSheet(questions: ReviewQuestion[]): string {
  const published = questions.filter(
    (question) => question.status === "published",
  );
  const lines = [
    "# Independent second review",
    "",
    "Review only published versions. You must be a named human different from the author and first expert reviewer. Write PASS, FIX or DROP after Verdict; explain FIX and DROP after Note. Do not edit question files.",
    "",
  ];
  for (const question of published) lines.push(...shown(question));
  return lines.join("\n");
}

/** Parse the append-only JSONL review register. */
export function parseSecondReviewRegister(text: string): SecondReviewEntry[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        throw new Error(`second-review register line ${index + 1} is not JSON`);
      }
      if (!value || typeof value !== "object") {
        throw new Error(`second-review register line ${index + 1} is invalid`);
      }
      const entry = value as Record<string, unknown>;
      if (
        typeof entry.id !== "string" ||
        !/^QA-\d{4,}$/.test(entry.id) ||
        typeof entry.print !== "string" ||
        !/^[0-9a-f]{10}$/.test(entry.print) ||
        typeof entry.reviewer !== "string" ||
        !realDate(String(entry.reviewed_on ?? "")) ||
        !["pass", "fix", "drop"].includes(String(entry.result)) ||
        (entry.note !== undefined && typeof entry.note !== "string") ||
        (entry.result !== "pass" && !String(entry.note ?? "").trim())
      ) {
        throw new Error(`second-review register line ${index + 1} is invalid`);
      }
      humanName(entry.reviewer);
      return entry as SecondReviewEntry;
    });
}

export function serializeSecondReviewRegister(
  entries: SecondReviewEntry[],
): string {
  return (
    entries.map((entry) => JSON.stringify(entry)).join("\n") +
    (entries.length ? "\n" : "")
  );
}

/**
 * Apply second-review verdicts without changing the question record/status.
 * A question version can be reviewed once; a changed version gets a new hash.
 */
export function applySecondReview(
  questions: ReviewQuestion[],
  blocks: FilledBlock[],
  reviewer: string,
  date: string,
  existing: SecondReviewEntry[],
): SecondReviewApplied {
  const name = humanName(reviewer);
  if (!realDate(date))
    throw new Error("the second-review date must be a real date");
  const byId = new Map(questions.map((question) => [question.id, question]));
  const counts = new Map<string, number>();
  const filled = blocks.filter(
    ({ value, note }) => value.trim() || note?.trim(),
  );
  for (const block of filled)
    counts.set(block.id, (counts.get(block.id) ?? 0) + 1);

  const entries: SecondReviewEntry[] = [];
  const reviewed: string[] = [];
  const held: SecondReviewHeld[] = [];
  for (const block of filled) {
    const question = byId.get(block.id);
    if (
      !question ||
      counts.get(block.id) !== 1 ||
      question.print !== block.print
    ) {
      held.push({
        id: block.id,
        reason: "unknown, duplicated or changed since the sheet was made",
      });
      continue;
    }
    if (question.status !== "published") {
      held.push({
        id: block.id,
        reason: `status is ${question.status}, not published`,
      });
      continue;
    }
    const lower = name.toLowerCase();
    if (lower === question.author.trim().toLowerCase()) {
      held.push({
        id: block.id,
        reason: "the author cannot second-review their own question",
      });
      continue;
    }
    if (question.reviewer && lower === question.reviewer.trim().toLowerCase()) {
      held.push({
        id: block.id,
        reason: "the first expert reviewer cannot perform the second review",
      });
      continue;
    }
    if (
      existing.some(
        (entry) => entry.id === block.id && entry.print === block.print,
      )
    ) {
      held.push({
        id: block.id,
        reason: "this published version already has a second-review record",
      });
      continue;
    }
    const result = block.value
      .toLowerCase()
      .replace(/[\s.!,;]+$/, "") as SecondReviewResult;
    if (!["pass", "fix", "drop"].includes(result)) {
      held.push({ id: block.id, reason: "write PASS, FIX or DROP" });
      continue;
    }
    const note = block.note?.trim();
    if (result !== "pass" && !note) {
      held.push({
        id: block.id,
        reason: `${result.toUpperCase()} needs a note`,
      });
      continue;
    }
    entries.push({
      id: block.id,
      print: block.print,
      reviewer: name,
      reviewed_on: date,
      result,
      ...(note ? { note } : {}),
    });
    reviewed.push(block.id);
  }
  return { entries, reviewed, held };
}

/** Coverage is complete only when at least one published question exists and every current version has a PASS. */
export function secondReviewSummary(
  questions: ReviewQuestion[],
  entries: SecondReviewEntry[],
): SecondReviewSummary {
  const published = questions.filter(
    (question) => question.status === "published",
  );
  const byId = new Map(published.map((question) => [question.id, question]));
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = `${entry.id}:${entry.print}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const stale = [
    ...new Set(
      entries
        .filter((entry) => {
          const question = byId.get(entry.id);
          const duplicate = (counts.get(`${entry.id}:${entry.print}`) ?? 0) > 1;
          const sameReviewer =
            question !== undefined &&
            [question.author, question.reviewer ?? ""].some(
              (name) =>
                name.trim().toLowerCase() ===
                entry.reviewer.trim().toLowerCase(),
            );
          return (
            !question ||
            question.print !== entry.print ||
            duplicate ||
            sameReviewer
          );
        })
        .map((entry) => entry.id),
    ),
  ];
  const gaps = published
    .filter(
      (question) =>
        entries.filter(
          (entry) => entry.id === question.id && entry.print === question.print,
        ).length !== 1 ||
        !entries.some(
          (entry) =>
            entry.id === question.id &&
            entry.print === question.print &&
            entry.result === "pass" &&
            entry.reviewer.trim().toLowerCase() !==
              question.author.trim().toLowerCase() &&
            entry.reviewer.trim().toLowerCase() !==
              (question.reviewer ?? "").trim().toLowerCase(),
        ),
    )
    .map((question) => question.id);
  const passed = published.length - gaps.length;
  return {
    published: published.length,
    passed,
    gaps,
    stale,
    complete: published.length > 0 && gaps.length === 0 && stale.length === 0,
  };
}
