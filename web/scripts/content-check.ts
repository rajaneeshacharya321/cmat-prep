import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { checkContentFiles } from "../src/lib/content-check";

/**
 * npm run content:check [-- folder]
 * Checks every .json file under the folder (default: ../content) against the
 * question schema. Exits 1 when anything is wrong or there is nothing to check.
 */

function jsonFilesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) return jsonFilesIn(full);
    return entry.name.endsWith(".json") ? [full] : [];
  });
}

function fail(message: string): never {
  console.error(`content:check: ${message}`);
  process.exit(1);
}

const root = resolve(process.argv[2] ?? join(process.cwd(), "..", "content"));
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  fail(`folder not found: ${root}`);
}

const paths = jsonFilesIn(root).sort();
if (paths.length === 0) fail(`no .json files under ${root}`);

const report = checkContentFiles(
  paths.map((path) => ({
    path: relative(root, path),
    text: readFileSync(path, "utf8"),
  })),
);

for (const problem of report.problems) {
  console.error(`FAIL ${problem.path}: ${problem.message}`);
}
console.log(
  `content:check: ${report.files} files, ${report.records} records, ${report.problems.length} problems`,
);
process.exitCode = report.problems.length === 0 ? 0 : 1;
