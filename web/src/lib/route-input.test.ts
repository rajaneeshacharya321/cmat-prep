import { describe, expect, it } from "vitest";

import {
  fail,
  isSlug,
  isUuid,
  MAX_ANSWERS,
  MAX_POSITION,
  readAnswers,
} from "./route-input";

const ID = "3f2b8c1e-9d4a-4e7b-8a61-5c0d2e9f7a13";
const OP = "4f2b8c1e-9d4a-4e7b-8a61-5c0d2e9f7a14";
const ok = {
  position: 0,
  chosen: 2,
  flagged: false,
  seq: 1,
  baseRevision: 0,
  clientId: ID,
  operationId: OP,
};

describe("fail", () => {
  it("builds the one error envelope", () => {
    expect(fail(400, "bad_input")).toEqual({
      status: 400,
      body: { error: "bad_input" },
    });
    expect(fail(404, "not_found").body).toEqual({ error: "not_found" });
  });
});

describe("isUuid", () => {
  it("accepts a UUID in either case", () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid(ID.toUpperCase())).toBe(true);
  });

  it("refuses anything else", () => {
    for (const bad of [
      "",
      "not-a-uuid",
      ID.slice(1),
      `${ID}0`,
      ` ${ID}`,
      `${ID}\n`,
      ID.replace(/-/g, ""),
      "3f2b8c1e-9d4a-4e7b-8a61-5c0d2e9f7a1g",
      "../" + ID,
      null,
      undefined,
      42,
      {},
      [ID],
    ]) {
      expect(isUuid(bad)).toBe(false);
    }
  });
});

describe("isSlug", () => {
  it("accepts lowercase words, digits and hyphens", () => {
    expect(isSlug("cmat-model-1")).toBe(true);
    expect(isSlug("a")).toBe(true);
    expect(isSlug("1-sample")).toBe(true);
    expect(isSlug("a".repeat(80))).toBe(true);
  });

  it("refuses odd shapes", () => {
    for (const bad of [
      "",
      "-cmat",
      "CMAT",
      "cmat_1",
      "cmat 1",
      "cmat/1",
      "../etc",
      "cmat\n",
      "cmat.json",
      "a".repeat(81),
      null,
      undefined,
      7,
      ["cmat"],
    ]) {
      expect(isSlug(bad)).toBe(false);
    }
  });
});

describe("readAnswers", () => {
  it("reads a good list and keeps only the four known fields", () => {
    const body = {
      answers: [
        { ...ok, extra: "dropped" },
        { ...ok, position: 4, chosen: null, flagged: true, seq: 2 },
        { ...ok, position: 9, chosen: 3, flagged: false, seq: 0 },
      ],
    };
    expect(readAnswers(body)).toEqual([
      ok,
      {
        position: 4,
        chosen: null,
        flagged: true,
        seq: 2,
        baseRevision: 0,
        clientId: ID,
        operationId: OP,
      },
      {
        position: 9,
        chosen: 3,
        flagged: false,
        seq: 0,
        baseRevision: 0,
        clientId: ID,
        operationId: OP,
      },
    ]);
  });

  it("carries the typed number of a numeric question and nothing else new", () => {
    const body = {
      answers: [
        { ...ok, chosen: null, number: 7.2, score: 99 },
        { ...ok, position: 1, chosen: null, number: null },
        { ...ok, position: 2 },
      ],
    };
    expect(readAnswers(body)).toEqual([
      {
        position: 0,
        chosen: null,
        number: 7.2,
        flagged: false,
        seq: 1,
        baseRevision: 0,
        clientId: ID,
        operationId: OP,
      },
      {
        position: 1,
        chosen: null,
        number: null,
        flagged: false,
        seq: 1,
        baseRevision: 0,
        clientId: ID,
        operationId: OP,
      },
      {
        position: 2,
        chosen: 2,
        flagged: false,
        seq: 1,
        baseRevision: 0,
        clientId: ID,
        operationId: OP,
      },
    ]);
  });

  it("refuses a number that is not a finite number the tables can hold", () => {
    for (const number of ["7", NaN, Infinity, 1e15, -1e15, {}, [], true]) {
      expect(
        readAnswers({ answers: [{ ...ok, chosen: null, number }] }),
      ).toBeNull();
    }
    expect(
      readAnswers({ answers: [{ ...ok, chosen: null, number: -123.456 }] }),
    ).not.toBeNull();
  });
  it("accepts an empty list", () => {
    expect(readAnswers({ answers: [] })).toEqual([]);
  });

  it("refuses a body that is not an object with a list", () => {
    for (const bad of [
      null,
      undefined,
      "answers",
      7,
      [ok],
      {},
      { answers: null },
      { answers: "x" },
      { answers: { 0: ok } },
    ]) {
      expect(readAnswers(bad)).toBeNull();
    }
  });

  it("caps the list at 500 answers", () => {
    const many = (n: number) => ({
      answers: Array.from({ length: n }, (_, i) => ({ ...ok, position: i })),
    });
    expect(readAnswers(many(MAX_ANSWERS))).toHaveLength(MAX_ANSWERS);
    expect(readAnswers(many(MAX_ANSWERS + 1))).toBeNull();
  });

  it("refuses a list that holds a non-object", () => {
    expect(readAnswers({ answers: [ok, null] })).toBeNull();
    expect(readAnswers({ answers: [ok, "x"] })).toBeNull();
  });

  it("bounds position", () => {
    expect(
      readAnswers({ answers: [{ ...ok, position: MAX_POSITION }] }),
    ).not.toBeNull();
    for (const position of [
      -1,
      MAX_POSITION + 1,
      1.5,
      NaN,
      Infinity,
      "1",
      null,
      undefined,
    ]) {
      expect(readAnswers({ answers: [{ ...ok, position }] })).toBeNull();
    }
  });

  it("keeps seq a whole, safe number", () => {
    expect(
      readAnswers({ answers: [{ ...ok, seq: Number.MAX_SAFE_INTEGER }] }),
    ).not.toBeNull();
    for (const seq of [
      -1,
      0.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 2,
      "1",
      null,
      undefined,
    ]) {
      expect(readAnswers({ answers: [{ ...ok, seq }] })).toBeNull();
    }
  });

  it("requires a safe server revision and a client UUID", () => {
    expect(readAnswers({ answers: [ok] })).not.toBeNull();
    for (const baseRevision of [
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      "0",
      null,
    ]) {
      expect(readAnswers({ answers: [{ ...ok, baseRevision }] })).toBeNull();
    }
    for (const clientId of ["", "not-a-uuid", null, 42]) {
      expect(readAnswers({ answers: [{ ...ok, clientId }] })).toBeNull();
    }
    for (const operationId of ["", "not-a-uuid", null, 42]) {
      expect(readAnswers({ answers: [{ ...ok, operationId }] })).toBeNull();
    }
  });

  it("keeps chosen to null or an option from 0 to 3", () => {
    for (const chosen of [0, 1, 2, 3, null]) {
      expect(readAnswers({ answers: [{ ...ok, chosen }] })).not.toBeNull();
    }
    for (const chosen of [4, -1, 1.5, NaN, "2", undefined, true]) {
      expect(readAnswers({ answers: [{ ...ok, chosen }] })).toBeNull();
    }
  });

  it("needs flagged to be a real boolean", () => {
    for (const flagged of [0, 1, "true", null, undefined]) {
      expect(readAnswers({ answers: [{ ...ok, flagged }] })).toBeNull();
    }
  });
});
