import { join, resolve } from "node:path";
import {
  computeContentStats,
  formatContentStats,
} from "../src/lib/content-stats";
import { isFolder, readContentFiles } from "./content-files";

/**
 * npm run content:stats [-- folder] [--json]
 *
 * Counts what is in the folder (default: ../content): questions by status,
 * section and topic, the share checked by a named human, records past
 * valid_until, and the next free ids to write into a new spreadsheet. A record
 * that fails the schema is left out of the counts: npm run content:check says
 * why. --json prints the same numbers as JSON.
 */

const USAGE = "usage: npm run content:stats [-- folder] [--json]";

function fail(message: string): never {
  console.error(`content:stats: ${message}\n${USAGE}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const unknown = args.find((arg) => arg.startsWith("--") && arg !== "--json");
if (unknown !== undefined) fail(`unknown option ${unknown}`);
const folders = args.filter((arg) => !arg.startsWith("--"));
if (folders.length > 1) fail("only one folder at a time");

const root = resolve(folders[0] ?? join(process.cwd(), "..", "content"));
if (!isFolder(root)) fail(`folder not found: ${root}`);

/** Today on this computer, as YYYY-MM-DD (valid_until dates are plain days). */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

const stats = computeContentStats(readContentFiles(root), localToday());
console.log(
  args.includes("--json")
    ? JSON.stringify(stats, null, 2)
    : formatContentStats(stats),
);
