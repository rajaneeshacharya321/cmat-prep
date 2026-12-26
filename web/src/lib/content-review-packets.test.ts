import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildCurrentReviewSectionPackets,
  checkCurrentReviewSectionPackets,
} from "./content-review-packets";

const contentRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../content",
);

// content/drafts/ is not in git: a fresh checkout and CI have no questions.
describe.skipIf(!existsSync(resolve(contentRoot, "drafts")))(
  "current reviewer section packets",
  () => {
    it("builds the expected 100 blind-solved questions by section", () => {
      const packets = buildCurrentReviewSectionPackets(contentRoot);
      expect(
        packets.map(({ section, expectedCount }) => [section, expectedCount]),
      ).toEqual([
        ["verbal", 40],
        ["quantitative", 26],
        ["logical", 16],
        ["general-awareness", 18],
      ]);
      expect(
        packets.reduce((total, packet) => total + packet.expectedCount, 0),
      ).toBe(100);
      expect(
        packets.every((packet) => /^[A-F0-9]{64}$/.test(packet.sha256)),
      ).toBe(true);
    });

    it("matches every current section packet to fresh canonical UTF-8 output", () => {
      const checks = checkCurrentReviewSectionPackets(contentRoot);
      expect(checks.map(({ matches }) => matches)).toEqual([
        true,
        true,
        true,
        true,
      ]);
      expect(checks.map(({ actualCount }) => actualCount)).toEqual([
        40, 26, 16, 18,
      ]);
      expect(
        checks.find(({ section }) => section === "general-awareness"),
      ).toMatchObject({
        hasUtf8Bom: true,
        hasExtraTerminalNewline: true,
        normalizedSha256: checks[3].sha256,
      });
    });
  },
);
