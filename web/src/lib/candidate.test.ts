import { describe, expect, it } from "vitest";

import { defaultCandidate, parseCandidate } from "./candidate";

describe("parseCandidate", () => {
  it("falls back to empty details when nothing usable is saved", () => {
    expect(parseCandidate(null)).toEqual(defaultCandidate);
    expect(parseCandidate("not json")).toEqual(defaultCandidate);
    expect(parseCandidate("5")).toEqual(defaultCandidate);
  });

  it("keeps the text fields and drops the ones of the wrong kind", () => {
    const raw = JSON.stringify({ name: "Sita", roll: 7, centre: "Thimi" });
    expect(parseCandidate(raw)).toEqual({
      name: "Sita",
      roll: "",
      programme: "",
      centre: "Thimi",
    });
  });

  it("cuts very long text", () => {
    const raw = JSON.stringify({ name: "x".repeat(200) });
    expect(parseCandidate(raw).name).toHaveLength(60);
  });
});
