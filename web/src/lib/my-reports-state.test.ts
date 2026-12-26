import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  fetchMyReports,
  loadMyReports,
  MY_REPORTS_NOT_SET_UP,
} from "./my-reports";

const row = {
  id: "r1",
  kind: "typo",
  note: null,
  status: "open",
  createdAt: "2026-12-24T01:00:00Z",
  handledAt: null,
  stem: "What is 2 + 2?",
};
const answers = (response: Response) => async () => response;
const text = (status: number, body: string) => new Response(body, { status });

describe("what the reports list can say (T-590)", () => {
  it("returns the items, including an empty list", async () => {
    expect(
      await loadMyReports(answers(Response.json({ items: [row] }))),
    ).toEqual({ kind: "items", items: [row] });
    expect(await loadMyReports(answers(Response.json({ items: [] })))).toEqual({
      kind: "items",
      items: [],
    });
  });

  it("names the missing setup only for 503 not_set_up", async () => {
    expect(
      await loadMyReports(
        answers(Response.json({ error: "not_set_up" }, { status: 503 })),
      ),
    ).toEqual({ kind: "not_set_up" });
  });

  it("stays silent for everything else", async () => {
    const quiet = [
      Response.json({ error: "accounts_off" }, { status: 503 }),
      text(503, "<html>bad gateway</html>"),
      text(503, ""),
      Response.json({ error: "not_signed_in" }, { status: 401 }),
      Response.json({ error: "rate_limited" }, { status: 429 }),
      Response.json({ error: "server_error" }, { status: 502 }),
      Response.json({ error: "not_set_up" }, { status: 200 }),
      Response.json({ items: "nope" }),
      Response.json({ items: [{ ...row, status: "gone" }] }),
      text(200, "not json"),
    ];
    for (const response of quiet) {
      expect(await loadMyReports(answers(response))).toEqual({ kind: "none" });
    }
    expect(
      await loadMyReports(async () => {
        throw new Error("offline");
      }),
    ).toEqual({ kind: "none" });
  });

  it("keeps fetchMyReports' old contract: an array or null", async () => {
    expect(
      await fetchMyReports(answers(Response.json({ items: [row] }))),
    ).toEqual([row]);
    expect(
      await fetchMyReports(
        answers(Response.json({ error: "not_set_up" }, { status: 503 })),
      ),
    ).toBeNull();
    expect(await fetchMyReports(answers(text(401, "{}")))).toBeNull();
  });

  it("says plainly what is missing, without schema words", () => {
    expect(MY_REPORTS_NOT_SET_UP).toContain("not set up");
    expect(MY_REPORTS_NOT_SET_UP).not.toMatch(/rpc|function|PGRST|migration/i);
  });

  it("is what the screen component shows", () => {
    const source = readFileSync(
      join(__dirname, "../components/history/my-reports.tsx"),
      "utf8",
    );
    expect(source).toContain("loadMyReports");
    expect(source).toContain("MY_REPORTS_NOT_SET_UP");
    expect(source).toContain('role="status"');
  });
});
