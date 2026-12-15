import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ContentFile } from "../src/lib/content-check";

/** Shared by the content scripts: find and read the question files. */

export function isFolder(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

function jsonFilesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) return jsonFilesIn(full);
    return entry.name.endsWith(".json") ? [full] : [];
  });
}

/** Every .json file under the folder, with paths relative to it and forward slashes. */
export function readContentFiles(root: string): ContentFile[] {
  return jsonFilesIn(root)
    .sort()
    .map((path) => ({
      path: relative(root, path).split("\\").join("/"),
      text: readFileSync(path, "utf8"),
    }));
}
