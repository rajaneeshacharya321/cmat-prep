// Bug hunt (t107): text with a NUL character reached the database, which cannot
// store it, so the student got a 502 instead of a 400.
import { describe, expect, it } from "vitest";

import { readToggle } from "./bookmarks-api";
import { recordConsent } from "./consents-api";
import { readReport } from "./reports-api";

const nul = "a\u0000b";

describe("NUL characters are refused before the database", () => {
  it("in a bookmark", () => {
    expect(readToggle({ questionId: nul, on: true })).toBeNull();
  });

  it("in a report id or note", () => {
    expect(readReport({ questionId: nul, kind: "typo" })).toBeNull();
    expect(
      readReport({ questionId: "q-1", kind: "typo", note: nul }),
    ).toBeNull();
  });

  it("in a consent version", async () => {
    // No client is needed: the body is refused first.
    const result = await recordConsent(null as never, {
      kind: "terms",
      version: nul,
      accepted: true,
    });
    expect(result).toEqual({ status: 400, body: { error: "bad_input" } });
  });
});
