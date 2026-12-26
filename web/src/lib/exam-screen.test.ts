import { describe, expect, it } from "vitest";
import {
  errorMessage,
  formatClock,
  isRetryableProblem,
  parseExplanation,
  parseTyped,
} from "./exam-screen";

describe("test screen helpers", () => {
  it("shows the clock with hours only when there are any", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-5)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3661)).toBe("1:01:01");
  });

  it("tells an empty box from a half-typed number", () => {
    expect(parseTyped("  ")).toBeNull();
    expect(parseTyped("-")).toBeUndefined();
    expect(parseTyped("1e3")).toBeUndefined();
    expect(parseTyped("12abc")).toBeUndefined();
    expect(parseTyped("7.5")).toBe(7.5);
    expect(parseTyped("1,200")).toBe(1200);
    expect(parseTyped("1,20,000.5")).toBe(120000.5);
    expect(parseTyped("1,5")).toBeUndefined();
    expect(parseTyped("12,34")).toBeUndefined();
    expect(parseTyped("-.5")).toBe(-0.5);
    expect(parseTyped("9999999999999999")).toBeUndefined();
  });

  it("reads an explanation and refuses anything else", () => {
    const good = { answer_line: "B", method: ["Add."] };
    expect(parseExplanation(good)).toEqual(good);
    expect(parseExplanation({ method: "Add." })).toBeNull();
    expect(parseExplanation(undefined)).toBeNull();
  });

  it("has words for every failure", () => {
    expect(errorMessage("not_signed_in")).toContain("Sign in");
    expect(errorMessage("not_set_up")).toContain("not set up yet");
    expect(errorMessage("test_expired")).toContain("being updated");
    expect(errorMessage("anything_else")).toContain("went wrong");
  });

  it("does not offer retries for owner-side setup gaps", () => {
    expect(isRetryableProblem("accounts_off")).toBe(false);
    expect(isRetryableProblem("not_set_up")).toBe(false);
    expect(isRetryableProblem("offline")).toBe(true);
    expect(isRetryableProblem("server_error")).toBe(true);
  });
});
