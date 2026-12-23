import { describe, expect, it } from "vitest";

import type { FetchLike } from "./attempt-client";
import { loadConsents, saveConsent } from "./consents-client";

const answer =
  (status: number, body: unknown, seen: unknown[] = []): FetchLike =>
  async (input, init) => {
    seen.push({ input, init });
    return { status, json: async () => body };
  };

const row = {
  kind: "terms",
  version: "2026-12-01",
  accepted: true,
  at: "2026-12-21T00:00:00Z",
};

describe("saveConsent", () => {
  it("posts the decision as JSON", async () => {
    const seen: unknown[] = [];
    const out = await saveConsent(
      "terms",
      "2026-12-01",
      true,
      answer(200, { ...row, recorded: true }, seen),
    );
    expect(out).toEqual({ ok: true, value: { ...row, recorded: true } });
    expect(seen).toMatchObject([
      {
        input: "/api/consents",
        init: {
          method: "POST",
          body: '{"kind":"terms","version":"2026-12-01","accepted":true}',
        },
      },
    ]);
  });

  it("passes a server error code on", async () => {
    const out = await saveConsent(
      "email",
      "v1",
      false,
      answer(401, { error: "not_signed_in" }),
    );
    expect(out).toEqual({ ok: false, error: "not_signed_in" });
  });

  it("reports an unknown failure body as server_error", async () => {
    const out = await saveConsent("privacy", "v1", true, answer(502, null));
    expect(out).toEqual({ ok: false, error: "server_error" });
  });

  it("reports a thrown fetch as network", async () => {
    const out = await saveConsent("privacy", "v1", true, async () => {
      throw new Error("offline");
    });
    expect(out).toEqual({ ok: false, error: "network" });
  });
});

describe("loadConsents", () => {
  it("reads the list with a plain GET", async () => {
    const seen: { input: string; init?: unknown }[] = [];
    const out = await loadConsents(answer(200, { items: [row] }, seen));
    expect(out).toEqual({ ok: true, value: { items: [row] } });
    expect(seen).toEqual([{ input: "/api/consents", init: undefined }]);
  });

  it("passes not_signed_in on", async () => {
    const out = await loadConsents(answer(401, { error: "not_signed_in" }));
    expect(out).toEqual({ ok: false, error: "not_signed_in" });
  });
});
