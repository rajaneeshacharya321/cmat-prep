import { join, resolve } from "node:path";
import { checkContentFiles } from "../src/lib/content-check";
import { checkContentStyle } from "../src/lib/content-style";
import { checkTestDefinitions } from "../src/lib/test-definition-check";
import { nepalToday } from "../src/lib/test-seed";
import {
  isFolder,
  readContentFiles,
  readTestDefinitions,
} from "./content-files";

/**
 * npm run content:check [-- folder]
 * Checks every .json file under the folder (default: ../content) against the
 * question schema, then the test definitions in tests/ (content:seed reads
 * them, so a bad one fails here first). Exits 1 when anything is wrong or
 * there is nothing to check.
 */

function fail(message: string): never {
  console.error(`content:check: ${message}`);
  process.exit(1);
}

const root = resolve(process.argv[2] ?? join(process.cwd(), "..", "content"));
if (!isFolder(root)) fail(`folder not found: ${root}`);

const files = readContentFiles(root);
if (files.length === 0) fail(`no .json files under ${root}`);

const report = checkContentFiles(files);
const tests = checkTestDefinitions(
  readTestDefinitions(root),
  files,
  nepalToday(),
);

for (const problem of [...report.problems, ...tests.problems]) {
  console.error(`FAIL ${problem.path}: ${problem.message}`);
}
for (const warning of tests.warnings) console.error(`warn ${warning}`);
for (const { path, message } of checkContentStyle(files)) {
  console.error(`warn ${path}: ${message}`);
}
const problemCount = report.problems.length + tests.problems.length;
console.log(
  `content:check: ${report.files} files, ${report.records} records, ${tests.definitions} test definitions, ${problemCount} problems`,
);
process.exitCode = problemCount === 0 ? 0 : 1;
