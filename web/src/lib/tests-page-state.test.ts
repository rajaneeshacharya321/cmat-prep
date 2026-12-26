import { describe, expect, it } from "vitest";

import { parseTestPageState } from "./tests-page-state";

const list = {
  items: [
    {
      slug: "mock-one",
      title: "Mock one",
      durationMinutes: 90,
      marksPerCorrect: 1,
      marksLostPerWrong: 0.25,
      questionCount: 100,
      attempts: 2,
      inProgress: true,
    },
  ],
};

describe("server-rendered test-list state", () => {
  it("accepts only the published test-list fields", () => {
    expect(parseTestPageState(200, list)).toEqual({ list, error: null });
    expect(
      parseTestPageState(200, {
        items: [{ ...list.items[0], answerKey: "must not pass" }],
      }).list?.items[0],
    ).not.toHaveProperty("answerKey");
  });

  it("turns malformed success responses into a safe server error", () => {
    expect(parseTestPageState(200, { items: [{ slug: "broken" }] })).toEqual({
      list: null,
      error: "server_error",
    });
  });

  it.each([
    [401, { error: "not_signed_in" }, "not_signed_in"],
    [503, { error: "accounts_off" }, "accounts_off"],
    [503, { error: "not_set_up" }, "not_set_up"],
    [429, { error: "rate_limited" }, "rate_limited"],
  ])("preserves the safe %s error code", (status, body, error) => {
    expect(parseTestPageState(status, body)).toEqual({ list: null, error });
  });

  it("does not expose arbitrary response text", () => {
    expect(parseTestPageState(500, "database secret details")).toEqual({
      list: null,
      error: "server_error",
    });
  });
});
