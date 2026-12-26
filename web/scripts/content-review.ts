import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type Applied,
  applyBlind,
  applyReview,
  blindSheet,
  expertSheet,
  publish,
  readSheet,
  reviewQuestions,
  scoreBlind,
} from "../src/lib/review-sheet";
import {
  applySecondReview,
  parseSecondReviewRegister,
  secondReviewSheet,
  secondReviewSummary,
  serializeSecondReviewRegister,
} from "../src/lib/second-review";
import { nepalToday } from "../src/lib/test-seed";
import { isFolder, readContentFiles } from "./content-files";

/**
 * npm run content:review -- blind  [--status draft] [--out file]
 * npm run content:review -- score  <filled blind sheet> [--solver "Name"]
 * npm run content:review -- expert [--status blind_solved] [--out file]
 * npm run content:review -- apply  <filled expert sheet> --reviewer "Name" [--date YYYY-MM-DD]
 * npm run content:review -- second [--out file]
 * npm run content:review -- second-apply <filled second-review sheet> --reviewer "Name" [--date YYYY-MM-DD]
 * npm run content:review -- second-stats
 * npm run content:review -- publish QA-0007 ... | --all
 * --content <folder> points at another content folder.
 */

function fail(message: string): never {
  console.error(`content:review: ${message}`);
  process.exit(1);
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function options() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        content: { type: "string" },
        status: { type: "string" },
        out: { type: "string" },
        reviewer: { type: "string" },
        date: { type: "string" },
        solver: { type: "string" },
        all: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    return fail(messageOf(error));
  }
}

const { values, positionals } = options();
const [command, sheetPath] = positionals;

const root = resolve(values.content ?? join(process.cwd(), "..", "content"));
if (!isFolder(root)) fail(`folder not found: ${root}`);
const files = readContentFiles(root);
const today = nepalToday();
const secondRegisterPath = join(
  root,
  "drafts",
  "review",
  "second-reviews.jsonl",
);

function secondRegister() {
  if (!existsSync(secondRegisterPath)) return [];
  try {
    return parseSecondReviewRegister(readFileSync(secondRegisterPath, "utf8"));
  } catch (error) {
    return fail(messageOf(error));
  }
}

function writeSecondSheet() {
  const questions = reviewQuestions(files).filter(
    (question) => question.status === "published",
  );
  if (questions.length === 0) {
    return fail(
      "no published questions; second-review coverage is not complete",
    );
  }
  const out = resolve(
    values.out ?? join(root, "drafts", "review", `second-${today}.md`),
  );
  mkdirSync(dirname(out), { recursive: true });
  try {
    writeFileSync(out, secondReviewSheet(questions), {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    const exists = (error as NodeJS.ErrnoException).code === "EEXIST";
    fail(exists ? `${out} exists: pass --out another-name.md` : String(error));
  }
  console.log(
    `content:review: ${questions.length} published questions in ${out}`,
  );
}

function filled(field: "Answer" | "Verdict") {
  if (!sheetPath) fail("name the filled sheet");
  let text: string;
  try {
    text = readFileSync(resolve(sheetPath), "utf8");
  } catch {
    return fail(`cannot read ${sheetPath}`);
  }
  const blocks = readSheet(text, field);
  if (blocks.length === 0) fail(`no "## QA-0001" blocks in ${sheetPath}`);
  return blocks;
}

function writeSheet(kind: "blind" | "expert", fallback: string) {
  const status = values.status ?? fallback;
  const questions = reviewQuestions(files).filter((q) => q.status === status);
  if (questions.length === 0) fail(`no questions with status ${status}`);
  const out = resolve(
    values.out ?? join(root, "drafts", "review", `${kind}-${today}.md`),
  );
  const text =
    kind === "blind" ? blindSheet(questions) : expertSheet(questions);
  mkdirSync(dirname(out), { recursive: true });
  try {
    // "wx": a sheet someone has started to fill in is never replaced.
    writeFileSync(out, text, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    const exists = (error as NodeJS.ErrnoException).code === "EEXIST";
    fail(exists ? `${out} exists: pass --out another-name.md` : String(error));
  }
  console.log(`content:review: ${questions.length} questions in ${out}`);
}

function save(result: Applied, status: string) {
  for (const { path, text } of result.files) {
    writeFileSync(join(root, path), text, "utf8");
  }
  for (const { id, reason } of result.held)
    console.log(`held ${id}: ${reason}`);
  console.log(
    `content:review: ${result.reviewed.length} records marked ${status}, ${result.held.length} held`,
  );
}

/** A refused name is a message for the person, not a stack trace. */
function attempt(work: () => Applied): Applied {
  try {
    return work();
  } catch (error) {
    return fail(messageOf(error));
  }
}

if (command === "blind") {
  writeSheet("blind", "self_checked");
} else if (command === "expert") {
  writeSheet("expert", "blind_solved");
} else if (command === "score") {
  const blocks = filled("Answer");
  const score = scoreBlind(reviewQuestions(files), blocks);
  for (const { id, given, key } of score.mismatched) {
    console.log(`MISMATCH ${id}: answered ${given}, key is ${key}`);
  }
  for (const id of score.blank) console.log(`blank ${id}`);
  for (const id of score.stale) {
    console.log(`stale ${id}: not found, listed twice or changed since`);
  }
  console.log(
    `content:review: ${score.matched.length} match, ${score.mismatched.length} mismatch, ${score.blank.length} blank, ${score.stale.length} stale`,
  );
  const { solver } = values;
  if (solver !== undefined) {
    save(
      attempt(() => applyBlind(files, blocks, solver)),
      "blind_solved",
    );
  }
  process.exitCode = score.mismatched.length || score.stale.length ? 1 : 0;
} else if (command === "apply") {
  const { reviewer } = values;
  if (!reviewer) fail('pass --reviewer "Full Name"');
  const date = values.date ?? today;
  if (date > today) fail(`--date ${date} is in the future`);
  const blocks = filled("Verdict");
  save(
    attempt(() => applyReview(files, blocks, reviewer, date)),
    "expert_reviewed",
  );
} else if (command === "second") {
  writeSecondSheet();
} else if (command === "second-apply") {
  const { reviewer } = values;
  if (!reviewer) fail('pass --reviewer "Full Name"');
  const date = values.date ?? today;
  if (date > today) fail(`--date ${date} is in the future`);
  const existing = secondRegister();
  let result: ReturnType<typeof applySecondReview>;
  try {
    result = applySecondReview(
      reviewQuestions(files),
      filled("Verdict"),
      reviewer,
      date,
      existing,
    );
  } catch (error) {
    fail(messageOf(error));
  }
  for (const { id, reason } of result.held) {
    console.log(`held ${id}: ${reason}`);
  }
  if (result.entries.length > 0) {
    mkdirSync(dirname(secondRegisterPath), { recursive: true });
    writeFileSync(
      secondRegisterPath,
      serializeSecondReviewRegister([...existing, ...result.entries]),
      "utf8",
    );
  }
  console.log(
    `content:review: ${result.reviewed.length} second reviews recorded, ${result.held.length} held`,
  );
} else if (command === "second-stats") {
  const summary = secondReviewSummary(reviewQuestions(files), secondRegister());
  console.log(
    `second-review coverage: ${summary.passed}/${summary.published}; complete: ${summary.complete}`,
  );
  if (summary.gaps.length) console.log(`gaps: ${summary.gaps.join(", ")}`);
  if (summary.stale.length)
    console.log(`stale register entries: ${summary.stale.join(", ")}`);
} else if (command === "publish") {
  const ids = positionals.slice(1);
  if (values.all === ids.length > 0) fail("name the ids, or pass --all");
  save(publish(files, values.all ? "all" : ids, today), "published");
} else {
  fail(
    "say blind, score, expert, apply, second, second-apply, second-stats or publish (see content/README.md)",
  );
}
