import { describe, expect, it } from "vitest";

import { secondsToWait, sendFailure, waitMessage } from "./email-resend";

const last = { email: "a@b.np", at: 1_000_000 };

describe("secondsToWait", () => {
  it("makes the same address wait a minute, whatever its case", () => {
    expect(secondsToWait(last, "a@b.np", last.at)).toBe(60);
    expect(secondsToWait(last, " A@B.NP ", last.at + 59_001)).toBe(1);
  });

  it("lets it through after the minute, or for another address", () => {
    expect(secondsToWait(last, "a@b.np", last.at + 60_000)).toBe(0);
    expect(secondsToWait(last, "c@b.np", last.at)).toBe(0);
    expect(secondsToWait(null, "a@b.np", last.at)).toBe(0);
  });
});

describe("messages", () => {
  it("counts seconds in words that agree", () => {
    expect(waitMessage(1)).toContain("wait 1 second:");
    expect(waitMessage(20)).toContain("wait 20 seconds:");
  });

  it("names a rate limit, and otherwise asks to check the address", () => {
    expect(sendFailure({ status: 429 })).toContain("Too many emails");
    expect(sendFailure({ status: 500 })).toContain("Check the address");
    expect(sendFailure(null)).toContain("Check the address");
  });
});
