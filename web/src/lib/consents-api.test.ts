import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { listConsents, recordConsent } from "./consents-api";

const row = {
  kind: "terms",
  version: "v1",
  accepted: true,
  at: "2026-12-21T01:00:00+00:00",
};

function fake(data: unknown, error: unknown = null) {
  const calls: unknown[][] = [];
  const client = {
    rpc: async (...args: unknown[]) => {
      calls.push(args);
      return { data, error };
    },
  } as unknown as SupabaseClient;
  return { calls, client };
}

describe("recordConsent", () => {
  it("saves a decision with a trimmed version", async () => {
    const { calls, client } = fake({ ...row, recorded: true, user_id: "x" });
    const result = await recordConsent(client, {
      kind: "terms",
      version: " v1 ",
      accepted: true,
    });
    expect(result).toEqual({ status: 200, body: { ...row, recorded: true } });
    expect(calls).toEqual([
      [
        "record_consent",
        { p_kind: "terms", p_version: "v1", p_accepted: true },
      ],
    ]);
  });

  it("refuses bad bodies without calling the database", async () => {
    const { calls, client } = fake(null);
    for (const body of [
      null,
      [],
      { kind: "ads", version: "v1", accepted: true },
      { kind: "terms", version: "  ", accepted: true },
      { kind: "terms", version: "v".repeat(41), accepted: true },
      { kind: "terms", version: "v1", accepted: "yes" },
    ]) {
      expect(await recordConsent(client, body)).toEqual({
        status: 400,
        body: { error: "bad_input" },
      });
    }
    expect(calls).toEqual([]);
  });

  it("maps the database's errors", async () => {
    const body = { kind: "email", version: "v1", accepted: false };
    for (const [error, status] of [
      [{ code: "42501" }, 401],
      [{ message: "limit_reached" }, 409],
      [{ message: "bad_input" }, 400],
      [{ message: "boom" }, 502],
    ] as const) {
      const result = await recordConsent(fake(null, error).client, body);
      expect(result.status).toBe(status);
    }
  });
});

describe("listConsents", () => {
  it("returns the listed fields only", async () => {
    const result = await listConsents(fake([{ ...row, id: 7 }]).client);
    expect(result).toEqual({ status: 200, body: { items: [row] } });
  });

  it("answers 502 for an unexpected shape", async () => {
    const result = await listConsents(fake({ nope: 1 }).client);
    expect(result.status).toBe(502);
  });
});
