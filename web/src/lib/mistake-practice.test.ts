import { describe, expect, it } from "vitest";

import { judge } from "./mistake-practice";

const choice = { kind: "choice" as const, correct: 2, correctNumber: null };
const numeric = {
  kind: "numeric" as const,
  correct: null,
  correctNumber: 12.5,
};

describe("answering a missed question again", () => {
  it("judges a picked option", () => {
    expect(judge(choice, 2, "")).toBe("right");
    expect(judge(choice, 0, "")).toBe("wrong");
    expect(judge(choice, null, "")).toBe("empty");
    expect(judge({ ...choice, correct: null }, 1, "")).toBe("unknown");
  });

  it("judges a typed number without calling a near one wrong", () => {
    expect(judge(numeric, null, " 12.50 ")).toBe("right");
    expect(judge(numeric, null, "12.4")).toBe("differs");
    expect(judge(numeric, null, "")).toBe("empty");
    expect(judge(numeric, null, "twelve")).toBe("empty");
  });
});
