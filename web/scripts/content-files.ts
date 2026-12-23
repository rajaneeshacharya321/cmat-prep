import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ContentFile } from "../src/lib/content-check";

/** Shared by the content scripts: find and read the question files. */

/** content/tests/ holds test definitions, which are not question records. */
const TESTS_FOLDER = "tests";

export function isFolder(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

function jsonFilesIn(folder: string, skip: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory())
      return full === skip ? [] : jsonFilesIn(full, skip);
    return entry.name.endsWith(".json") ? [full] : [];
  });
}

function readAll(root: string, paths: string[]): ContentFile[] {
  return paths.sort().map((path) => ({
    path: relative(root, path).split("\\").join("/"),
    text: readFileSync(path, "utf8"),
  }));
}

/**
 * Every question .json file under the folder, with paths relative to it and
 * forward slashes. The tests/ folder at the top is left out.
 */
export function readContentFiles(root: string): ContentFile[] {
  return readAll(root, jsonFilesIn(root, join(root, TESTS_FOLDER)));
}

/** The test definitions: the .json files directly in content/tests/. */
export function readTestDefinitions(root: string): ContentFile[] {
  const folder = join(root, TESTS_FOLDER);
  if (!isFolder(folder)) return [];
  const paths = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(folder, entry.name));
  return readAll(root, paths);
}
