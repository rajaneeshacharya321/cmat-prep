import { describe, expect, it, vi } from "vitest";

import { fetchMyReports, listMyReports, parseMyReports } from "./my-reports";

const row = {
  id: "r1",
  kind: "typo",
  note: null,
  status: "open",
  createdAt: "2026-12-24T01:00:00Z",
  handledAt: null,
  stem: "What is 2 + 2?",
};
const client = (answer: unknown) =>
  ({ rpc: vi.fn(async () => answer) }) as never;

describe("own question reports", () => {
  it("keeps only the listed fields", () => {
    expect(parseMyReports({ items: [{ ...row, userId: "x" }] })).toEqual([row]);
    expect(parseMyReports({ items: [{ ...row, status: "gone" }] })).toBeNull();
    expect(parseMyReports(null)).toBeNull();
  });

  it("maps the database's answers", async () => {
    expect(
      await listMyReports(client({ data: { items: [row] }, error: null })),
    ).toEqual({ status: 200, body: { items: [row] } });
    expect(
      (await listMyReports(client({ error: { code: "42501" } }))).status,
    ).toBe(401);
    expect(
      (await listMyReports(client({ error: { message: "boom" } }))).status,
    ).toBe(502);
  });

  it("gives the screen nothing rather than a broken list", async () => {
    const answers = (response: Response) => async () => response;
    expect(
      await fetchMyReports(answers(Response.json({ items: [row] }))),
    ).toEqual([row]);
    expect(
      await fetchMyReports(answers(new Response("{}", { status: 401 }))),
    ).toBeNull();
    expect(
      await fetchMyReports(async () => {
        throw new Error("offline");
      }),
    ).toBeNull();
  });
});
