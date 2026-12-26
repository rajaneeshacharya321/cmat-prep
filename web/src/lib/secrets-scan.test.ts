// T-090 (part): no secrets in tracked files (AGENTS.md rule 9).
// Failures name the file and the kind of match, never the matched text.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { GitPatchScanner, secretKindsIn } from "./secrets-scan";

const root = path.resolve(process.cwd(), "..");
const tracked = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

describe("secrets scan", () => {
  it("recognises a key shape", () => {
    // Built at run time, so this file does not match itself.
    expect(secretKindsIn("AKIA" + "A".repeat(16))).toEqual([
      "AWS access key id",
    ]);
    expect(
      secretKindsIn(["sb", "secret"].join("_") + "_" + "A".repeat(20)),
    ).toEqual(["Supabase secret key"]);
    expect(secretKindsIn("nothing here")).toEqual([]);
  });

  it("scans added history lines and never includes matched values", () => {
    const scanner = new GitPatchScanner();
    scanner.consume("__CMAT_COMMIT__abc123def456");
    scanner.consume("diff --git a/docs/example.md b/docs/example.md");
    scanner.consume("+AKIA" + "A".repeat(16));
    scanner.consume("-AKIA" + "B".repeat(16));
    scanner.consume("+++ b/docs/example.md");

    expect(scanner.commitCount).toBe(1);
    expect(scanner.findings).toEqual([
      {
        commit: "abc123def456",
        path: "docs/example.md",
        kind: "AWS access key id",
      },
    ]);
    expect(JSON.stringify(scanner.findings)).not.toContain("AKIA");
  });

  it("tracks no env file apart from the example", () => {
    const env = tracked().filter((file) => {
      const name = path.basename(file);
      return /^\.env(\.|$)/.test(name) && !name.endsWith(".example");
    });
    expect(env).toEqual([]);
  });

  it("has no key-shaped text in tracked files", () => {
    const hits: string[] = [];
    for (const file of tracked()) {
      const full = path.join(root, file);
      const stat = statSync(full, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size > 2_000_000) continue;
      for (const name of secretKindsIn(readFileSync(full, "utf8"))) {
        hits.push(`${file}: ${name}`);
      }
    }
    expect(hits).toEqual([]);
  }, 30_000);
});
