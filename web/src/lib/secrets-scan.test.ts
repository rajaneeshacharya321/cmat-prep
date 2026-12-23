// T-090 (part): no secrets in tracked files (AGENTS.md rule 9).
// Failures name the file and the kind of match, never the matched text.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SHAPES: [string, RegExp][] = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{20,}/],
  ["JSON web token", /eyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Google OAuth secret", /GOCSPX-[0-9A-Za-z_-]{20,}/],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50,}/],
  ["AWS access key id", /AKIA[0-9A-Z]{16}/],
  ["database URL with a password", /postgres(ql)?:\/\/[^\s:/@]+:[^\s@[<$]+@/],
];

const shapesIn = (text: string) =>
  SHAPES.filter(([, shape]) => shape.test(text)).map(([name]) => name);

const root = path.resolve(process.cwd(), "..");
const tracked = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

describe("secrets scan", () => {
  it("recognises a key shape", () => {
    // Built at run time, so this file does not match itself.
    expect(shapesIn("AKIA" + "A".repeat(16))).toEqual(["AWS access key id"]);
    expect(shapesIn("nothing here")).toEqual([]);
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
      for (const name of shapesIn(readFileSync(full, "utf8"))) {
        hits.push(`${file}: ${name}`);
      }
    }
    expect(hits).toEqual([]);
  }, 30_000);
});
