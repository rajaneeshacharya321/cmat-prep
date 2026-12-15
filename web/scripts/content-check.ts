import { join, resolve } from "node:path";
import { checkContentFiles } from "../src/lib/content-check";
import { isFolder, readContentFiles } from "./content-files";

/**
 * npm run content:check [-- folder]
 * Checks every .json file under the folder (default: ../content) against the
 * question schema. Exits 1 when anything is wrong or there is nothing to check.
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

for (const problem of report.problems) {
  console.error(`FAIL ${problem.path}: ${problem.message}`);
}
console.log(
  `content:check: ${report.files} files, ${report.records} records, ${report.problems.length} problems`,
);
process.exitCode = report.problems.length === 0 ? 0 : 1;
