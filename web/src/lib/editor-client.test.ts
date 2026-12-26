import { describe, expect, it, vi } from "vitest";

import { listReports } from "./editor-api";
import { fetchReports, markReport } from "./editor-client";

const row = {
  id: "11111111-1111-1111-1111-111111111111",
  userId: "someone",
  questionId: "QA-0001",
  test: "mock-1",
  kind: "wrong_answer",
  note: "B is right",
  createdAt: "2026-12-24T01:00:00Z",
};

const answers = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

describe("fetchReports", () => {
  it("keeps the listed fields and drops who reported", async () => {
    const fetcher = answers({ items: [row], next: null });
    const result = await fetchReports("open", fetcher);
    expect(fetcher.mock.calls[0][0]).toBe("/api/editor/reports?status=open");
    expect(result.ok && result.value.more).toBe(false);
    expect(result.ok && result.value.items[0]).not.toHaveProperty("userId");
    expect(result.ok && result.value.items[0].questionId).toBe("QA-0001");
  });

  it("names a refusal, a broken answer and no connection", async () => {
    expect(
      await fetchReports("open", answers({ error: "not_editor" }, 403)),
    ).toEqual({ ok: false, error: "not_editor" });
    expect(await fetchReports("open", answers({ items: [{}] }))).toEqual({
      ok: false,
      error: "server_error",
    });
    const down = vi.fn<typeof fetch>(async () => {
      throw new Error("down");
    });
    expect(await fetchReports("open", down)).toEqual({
      ok: false,
      error: "network",
    });
  });
});

describe("markReport", () => {
  it("posts the id and the new status", async () => {
    const fetcher = answers({});
    expect((await markReport(row.id, "fixed", fetcher)).ok).toBe(true);
    const init = fetcher.mock.calls[0][1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      id: row.id,
      status: "fixed",
    });
  });
});

describe("a project without the editor migration", () => {
  it("says it is not set up, not that the server broke", async () => {
    const client = {
      rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
    } as unknown as Parameters<typeof listReports>[0];
    expect(await listReports(client, "open")).toEqual({
      status: 503,
      body: { error: "not_set_up" },
    });
  });
});

describe("editor MFA gate", () => {
  it("returns a clear 403 when the database requires a second factor", async () => {
    const client = {
      rpc: async () => ({
        data: null,
        error: { message: "editor_mfa_required" },
      }),
    } as unknown as Parameters<typeof listReports>[0];
    expect(await listReports(client, "open")).toEqual({
      status: 403,
      body: { error: "editor_mfa_required" },
    });
  });
});
