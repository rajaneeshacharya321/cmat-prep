import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCurrentReviewSectionPackets } from "../src/lib/content-review-packets";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    content: { type: "string" },
    write: { type: "boolean", default: false },
  },
});

if (positionals.length > 0) {
  throw new Error(
    "usage: npx tsx scripts/content-review-packets.ts [--content folder] [--write]",
  );
}

const contentRoot = resolve(
  values.content ?? join(process.cwd(), "..", "content"),
);
const reviewRoot = join(contentRoot, "drafts", "review");
const checks = checkCurrentReviewSectionPackets(contentRoot);
const mismatches = checks.filter((check) => !check.matches);

if (values.write) {
  const protectedMismatches = mismatches.filter((check) => !check.writable);
  for (const check of mismatches) {
    if (!check.writable) {
      console.error(`${check.file}: mismatch; protected packet left unchanged`);
      continue;
    }
    writeFileSync(join(reviewRoot, check.file), check.text, {
      encoding: "utf8",
    });
    console.log(
      `${check.file}: wrote ${check.expectedCount} blocks (${check.sha256})`,
    );
  }
  if (protectedMismatches.length > 0) process.exitCode = 1;
} else {
  for (const check of checks) {
    const status = check.matches ? "PASS" : "FAIL";
    console.log(
      `${status} ${check.file}: ${check.actualCount}/${check.expectedCount} blocks; raw=${check.actualSha256 ?? "missing"}; normalized=${check.normalizedSha256 ?? "missing"}; expected=${check.sha256}${check.hasUtf8Bom ? "; UTF-8 BOM present" : ""}${check.hasExtraTerminalNewline ? "; extra terminal newline" : ""}`,
    );
    if (check.difference) {
      console.log(
        `  first difference at ${check.difference.index}: actual=${JSON.stringify(check.difference.actual)} expected=${JSON.stringify(check.difference.expected)}`,
      );
    }
  }
  if (mismatches.length > 0) {
    console.error(
      "Packets differ from fresh canonical UTF-8 output. Re-run with --write to repair writable section packets.",
    );
    process.exitCode = 1;
  }
}
