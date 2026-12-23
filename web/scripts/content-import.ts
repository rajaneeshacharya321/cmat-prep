import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { checkContentFiles } from "../src/lib/content-check";
import { checkContentStyle } from "../src/lib/content-style";
import {
  formatImportProblem,
  importTemplateCsv,
  planImport,
} from "../src/lib/content-import";
import { isFolder, readContentFiles } from "./content-files";

/**
 * npm run content:import -- questions.csv [--dry-run] [--into drafts|bank] [--content folder]
 * npm run content:import -- --template my-questions.csv
 *
 * Turns a spreadsheet CSV (one row per question) into question files under
 * content/drafts/ (or content/bank/). Everything is checked first, against the
 * schema and against every record already in content/. One problem and nothing
 * is written. The columns are listed in content/README.md.
 */

const USAGE = `usage:
  npm run content:import -- questions.csv [--dry-run] [--into drafts|bank] [--content folder]
  npm run content:import -- --template my-questions.csv`;

function fail(message: string): never {
  console.error(`content:import: ${message}`);
  process.exit(1);
}

type Options = {
  csv?: string;
  template?: string;
  dryRun: boolean;
  into: string;
  content: string;
};

function readOptions(args: string[]): Options {
  const options: Options = {
    dryRun: false,
    into: "drafts",
    content: join(process.cwd(), "..", "content"),
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    const value = () => {
      const next = args[i + 1];
      if (next === undefined || next.startsWith("--")) {
        fail(`${arg} needs a value\n${USAGE}`);
      }
      i += 1;
      return next;
    };
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--into") options.into = value();
    else if (arg === "--content") options.content = resolve(value());
    else if (arg === "--template") options.template = value();
    else if (arg.startsWith("--")) fail(`unknown option ${arg}\n${USAGE}`);
    else if (options.csv === undefined) options.csv = arg;
    else fail(`only one CSV file at a time\n${USAGE}`);
  }
  return options;
}

const options = readOptions(process.argv.slice(2));

if (options.template !== undefined) {
  const target = resolve(options.template);
  if (existsSync(target)) fail(`${target} already exists: choose a new name`);
  mkdirSync(dirname(target), { recursive: true });
  // The byte order mark tells Excel the file is UTF-8.
  writeFileSync(target, `\uFEFF${importTemplateCsv()}`, "utf8");
  console.log(`content:import: wrote the template to ${target}`);
  process.exit(0);
}

const csvArg = options.csv;
if (csvArg === undefined) fail(`no CSV file given\n${USAGE}`);
if (options.into !== "drafts" && options.into !== "bank") {
  fail("--into must be drafts or bank");
}
const csvPath = resolve(csvArg);
if (!existsSync(csvPath)) fail(`file not found: ${csvPath}`);
if (!isFolder(options.content)) {
  fail(`content folder not found: ${options.content}`);
}

const plan = planImport(
  readFileSync(csvPath, "utf8"),
  readContentFiles(options.content),
  options.into,
);
if (!plan.ok) {
  for (const problem of plan.problems) {
    console.error(`FAIL ${formatImportProblem(problem)}`);
  }
  fail(`${plan.problems.length} problems, nothing was written`);
}

const clashes = plan.files.filter((file) =>
  existsSync(join(options.content, file.path)),
);
if (clashes.length > 0) {
  fail(
    `these files already exist, nothing was written: ${clashes.map((file) => file.path).join(", ")}`,
  );
}

for (const { path, message } of checkContentStyle(plan.files)) {
  console.error(`warn ${path}: ${message}`);
}

const { summary } = plan;
const what = `${summary.rows} rows: ${summary.singleChoice} single choice, ${summary.numeric} numeric, ${summary.passageSets} passage sets (${summary.questions} questions)`;
const folder = join(options.content, options.into);

if (options.dryRun) {
  console.log(
    `content:import (dry run): ${what}; would write ${summary.files} files to ${folder}`,
  );
  process.exit(0);
}

mkdirSync(folder, { recursive: true });
for (const file of plan.files) {
  writeFileSync(join(options.content, file.path), file.text, "utf8");
}
console.log(
  `content:import: wrote ${summary.files} files to ${folder} (${what})`,
);

const report = checkContentFiles(readContentFiles(options.content));
for (const problem of report.problems) {
  console.error(`FAIL ${problem.path}: ${problem.message}`);
}
console.log(
  `content:check on all of ${options.content}: ${report.files} files, ${report.records} records, ${report.problems.length} problems`,
);
process.exitCode = report.problems.length === 0 ? 0 : 1;
