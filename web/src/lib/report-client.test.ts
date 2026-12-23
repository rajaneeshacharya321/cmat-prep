import { describe, expect, it } from "vitest";

import type { FetchLike } from "./attempt-client";
import { sendReport } from "./report-client";

const answer =
  (status: number, body: unknown, seen: unknown[] = []): FetchLike =>
  async (input, init) => {
    seen.push({ input, init });
    return { status, json: async () => body };
  };
const report = { questionId: "q-1", kind: "typo" } as const;

describe("sendReport", () => {
  it("posts the report and says it was new", async () => {
    const seen: unknown[] = [];
    const out = await sendReport(
      report,
      answer(201, { id: "a", created: true }, seen),
    );
    expect(out).toEqual({ ok: true, created: true });
    expect(seen).toMatchObject([
      {
        input: "/api/reports",
        init: { method: "POST", body: JSON.stringify(report) },
      },
    ]);
  });

  it("says when only the note was replaced", async () => {
    const out = await sendReport(
      report,
      answer(200, { id: "a", created: false }),
    );
    expect(out).toEqual({ ok: true, created: false });
  });

  it("passes the server's code on", async () => {
    const out = await sendReport(
      report,
      answer(429, { error: "rate_limited" }),
    );
    expect(out).toEqual({ ok: false, error: "rate_limited" });
  });

  it("treats an odd reply as a server fault", async () => {
    const out = await sendReport(report, answer(200, null));
    expect(out).toEqual({ ok: false, error: "server_error" });
  });

  it("says network when the call fails", async () => {
    const out = await sendReport(report, async () => {
      throw new Error("offline");
    });
    expect(out).toEqual({ ok: false, error: "network" });
  });
});
