// @vitest-environment node
// The biggest save the checks accept must also pass the size limit, or a long
// offline sitting could never be sent (t510).
import { describe, expect, it } from "vitest";

import { MAX_QUESTION_SECONDS } from "./attempt-run";
import { SAVE_MAX_BYTES } from "./attempts-route";
import { MAX_ANSWERS, MAX_POSITION, readAnswers } from "./route-input";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("the largest answer save", () => {
  it("is accepted and fits under the cap", () => {
    const answers = Array.from({ length: MAX_ANSWERS }, () => ({
      position: MAX_POSITION,
      chosen: null,
      number: -123456789012.34567,
      flagged: false,
      seq: Number.MAX_SAFE_INTEGER,
      secondsSpent: MAX_QUESTION_SECONDS,
      baseRevision: Number.MAX_SAFE_INTEGER,
      clientId: UUID,
      operationId: UUID,
    }));
    expect(readAnswers({ answers })).toHaveLength(MAX_ANSWERS);
    const bytes = new TextEncoder().encode(JSON.stringify({ answers })).length;
    expect(bytes).toBeLessThanOrEqual(SAVE_MAX_BYTES);
  });
});
