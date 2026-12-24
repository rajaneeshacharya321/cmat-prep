import { describe, expect, it } from "vitest";

import { AttemptError, createAttemptClient } from "./attempt-client";
import { codeOf, errorMessage } from "./exam-screen";

// The day's limit used to arrive as "something went wrong", worth a retry.
describe("starting a test past the daily limit", () => {
  it("says so and does not call a retry worthwhile", async () => {
    const client = createAttemptClient({
      fetch: async () => ({
        status: 429,
        json: async () => ({ error: "too_many_attempts" }),
      }),
    });
    const error = await client.start("demo").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AttemptError);
    expect((error as AttemptError).retryable).toBe(false);
    expect(errorMessage(codeOf(error))).toContain("24 hours");
  });
});
