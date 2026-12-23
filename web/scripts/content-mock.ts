import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { mockFormat } from "../src/lib/exam-settings";
import { buildMock } from "../src/lib/mock-build";
import {
  MAX_SHARED_SHARE,
  mixLines,
  mockDefinition,
  sharedShare,
} from "../src/lib/mock-definition";
import {
  checkQuestionRecord,
  type QuestionRecord,
} from "../src/lib/question-schema";
import { nepalToday, testDefinitionSchema } from "../src/lib/test-seed";
import {
  isFolder,
  readContentFiles,
  readTestDefinitions,
} from "./content-files";

/**
 * npm run content:mock -- --slug mock-1 [--seed 1] [--title "Mock 1"] [--content folder] [--dry-run]
 *
 * Picks a full mock from the published, still valid records and writes it to
 * content/tests/<slug>.json, unpublished. The same records, seed and day give
 * the same mock. An existing file is never overwritten. Check the file with
 * npm run content:seed -- --dry-run.
 */

const USAGE = `usage: npm run content:mock -- --slug mock-1 [--seed 1] [--title "Mock 1"] [--content folder] [--dry-run]`;

function fail(message: string): never {
  console.error(`content:mock: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const values: Record<string, string> = {};
let dryRun = false;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--dry-run") dryRun = true;
  else if (["--slug", "--seed", "--title", "--content"].includes(arg)) {
    const next = args[i + 1];
    if (next === undefined || next.startsWith("--")) {
      fail(`${arg} needs a value\n${USAGE}`);
    }
    values[arg.slice(2)] = next;
    i += 1;
  } else fail(`unknown argument ${arg}\n${USAGE}`);
}

const slug = values.slug ?? fail(`--slug is needed\n${USAGE}`);
const seed = Number(values.seed ?? "1");
if (!Number.isSafeInteger(seed)) fail("--seed must be a whole number");
const content = resolve(values.content ?? join(process.cwd(), "..", "content"));
if (!isFolder(content)) fail(`content folder not found: ${content}`);

/** Records with problems are left out: content:check reports them. */
const pool: QuestionRecord[] = [];
for (const file of readContentFiles(content)) {
  let data: unknown;
  try {
    data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
  } catch {
    continue;
  }
  for (const item of Array.isArray(data) ? data : [data]) {
    const checked = checkQuestionRecord(item);
    if (checked.ok) pool.push(checked.record);
  }
}

const built = buildMock(mockFormat, pool, seed, nepalToday());
const result = mockDefinition(built, mockFormat, {
  slug,
  title: values.title ?? `Practice mock (${slug})`,
});
if (!result.ok) {
  for (const problem of result.problems) console.error(`  ${problem}`);
  fail("no full mock can be made, nothing was written");
}

const sets = new Map(
  pool.flatMap((record) =>
    record.type === "passage_set"
      ? [[record.id, record.questions.map((question) => question.id)] as const]
      : [],
  ),
);
for (const file of readTestDefinitions(content)) {
  let data: unknown;
  try {
    data = JSON.parse(file.text.replace(/^\uFEFF/, ""));
  } catch {
    fail(`${file.path} is not valid JSON, so the overlap cannot be checked`);
  }
  const other = testDefinitionSchema.safeParse(data);
  if (!other.success) {
    fail(`${file.path} is not a test file, so the overlap cannot be checked`);
  }
  // The same slug is refused when writing, with a clearer message.
  if (other.data.slug === slug) continue;
  const share = sharedShare(
    result.definition.questions,
    other.data.questions,
    sets,
  );
  if (share > MAX_SHARED_SHARE) {
    fail(
      `${Math.round(share * 100)}% of these questions are already in ${file.path} (limit ${MAX_SHARED_SHARE * 100}%), try another --seed`,
    );
  }
}

for (const line of mixLines(built, pool)) console.error(`  ${line}`);
const count = built.sections.reduce((sum, part) => sum + part.questions, 0);
if (dryRun) {
  console.error(`content:mock (dry run): ${count} questions for ${slug}`);
  process.exit(0);
}
const folder = join(content, "tests");
const target = join(folder, `${result.definition.slug}.json`);
mkdirSync(folder, { recursive: true });
try {
  writeFileSync(target, `${JSON.stringify(result.definition, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === "EEXIST") {
    fail(`${target} already exists, pick a new slug`);
  }
  throw error;
}
console.error(`content:mock: wrote ${count} questions to ${target}`);
