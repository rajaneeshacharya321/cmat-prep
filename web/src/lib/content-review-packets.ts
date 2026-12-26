import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readContentFiles } from "../../scripts/content-files";
import { expertSheet, reviewQuestions } from "./review-sheet";

export const CURRENT_REVIEW_SECTION_PACKETS = [
  {
    section: "verbal",
    file: "expert-verbal-2026-12-24-current.md",
    expectedCount: 40,
    writable: true,
  },
  {
    section: "quantitative",
    file: "expert-quantitative-2026-12-24-current.md",
    expectedCount: 26,
    writable: true,
  },
  {
    section: "logical",
    file: "expert-logical-2026-12-24-current.md",
    expectedCount: 16,
    writable: true,
  },
  {
    section: "general-awareness",
    file: "expert-general-awareness-2026-12-24-current.md",
    expectedCount: 18,
    writable: false,
  },
] as const;

export type CurrentReviewSectionPacket = {
  section: (typeof CURRENT_REVIEW_SECTION_PACKETS)[number]["section"];
  file: string;
  expectedCount: number;
  writable: boolean;
  text: string;
  sha256: string;
};

export type CurrentReviewSectionPacketCheck = CurrentReviewSectionPacket & {
  exists: boolean;
  hasUtf8Bom: boolean;
  hasExtraTerminalNewline: boolean;
  actualCount: number;
  actualSha256: string | null;
  normalizedSha256: string | null;
  matches: boolean;
  difference: { index: number; actual: string; expected: string } | null;
};

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").toUpperCase();
}

function blockCount(text: string): number {
  return [...text.matchAll(/^## QA-\d{4,}\s*$/gm)].length;
}

function firstDifference(
  actual: string,
  expected: string,
): { index: number; actual: string; expected: string } | null {
  if (actual === expected) return null;
  let index = 0;
  while (
    index < actual.length &&
    index < expected.length &&
    actual[index] === expected[index]
  ) {
    index += 1;
  }
  const start = Math.max(0, index - 24);
  return {
    index,
    actual: actual.slice(start, index + 48),
    expected: expected.slice(start, index + 48),
  };
}

/** Build the four current section packets from the canonical question renderer. */
export function buildCurrentReviewSectionPackets(
  contentRoot: string,
): CurrentReviewSectionPacket[] {
  const questions = reviewQuestions(readContentFiles(contentRoot)).filter(
    (question) => question.status === "blind_solved",
  );

  return CURRENT_REVIEW_SECTION_PACKETS.map((definition) => {
    const selected = questions.filter(
      (question) => question.section === definition.section,
    );
    if (selected.length !== definition.expectedCount) {
      throw new Error(
        `${definition.section}: expected ${definition.expectedCount} blind-solved questions, found ${selected.length}`,
      );
    }
    const text = expertSheet(selected);
    return {
      ...definition,
      expectedCount: definition.expectedCount,
      text,
      sha256: sha256(text),
    };
  });
}

/** Compare current packet bytes to fresh canonical UTF-8 output; never writes. */
export function checkCurrentReviewSectionPackets(
  contentRoot: string,
): CurrentReviewSectionPacketCheck[] {
  const reviewRoot = join(contentRoot, "drafts", "review");
  return buildCurrentReviewSectionPackets(contentRoot).map((packet) => {
    const path = join(reviewRoot, packet.file);
    const exists = existsSync(path);
    const actual = exists ? readFileSync(path, "utf8") : "";
    const hasUtf8Bom = actual.startsWith("\uFEFF");
    const withoutBom = hasUtf8Bom ? actual.slice(1) : actual;
    const hasExtraTerminalNewline =
      withoutBom.endsWith("\n\n") && packet.text.endsWith("\n");
    const normalized = hasExtraTerminalNewline
      ? withoutBom.slice(0, -1)
      : withoutBom;
    return {
      ...packet,
      exists,
      hasUtf8Bom,
      hasExtraTerminalNewline,
      actualCount: blockCount(normalized),
      actualSha256: exists ? sha256(actual) : null,
      normalizedSha256: exists ? sha256(normalized) : null,
      matches: exists && normalized === packet.text,
      difference: exists ? firstDifference(normalized, packet.text) : null,
    };
  });
}
