import { describe, expect, it } from "vitest";

import { listMistakes } from "./mistakes-api";
import { fetchMistakes } from "./mistakes-client";

type Client = Parameters<typeof listMistakes>[0];

const item = {
  questionId: "q-a",
  section: "verbal",
  stem: "A?",
  options: ["1", "2", "3", "4"],
  kind: "choice",
  unit: null,
  chosen: 2,
  number: null,
  correct: 0,
  correctNumber: null,
  explanation: null,
  outcome: "wrong",
  missedAt: "2026-12-24T01:00:00+00:00",
};

function client(data: unknown, error: unknown = null) {
  const calls: unknown[] = [];
  const supabase = {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args]);
      return { data, error };
    },
  } as unknown as Client;
  return { supabase, calls };
}

const none = { limit: null, offset: null };

describe("listMistakes", () => {
  it("asks with the defaults and keeps only the listed fields", async () => {
    const { supabase, calls } = client({
      items: [{ ...item, userId: "someone" }],
      total: 1,
      extra: true,
    });
    expect(await listMistakes(supabase, none)).toEqual({
      status: 200,
      body: { items: [item], total: 1 },
    });
    expect(calls).toEqual([["list_my_mistakes", { p_limit: 20, p_offset: 0 }]]);
  });

  it("refuses a bad query without asking the database", async () => {
    const { supabase, calls } = client(null);
    for (const query of [
      { limit: "0", offset: null },
      { limit: "51", offset: null },
      { limit: "5.0", offset: null },
      { limit: null, offset: "-1" },
      { limit: null, offset: "5001" },
      { limit: null, offset: "1e1" },
    ]) {
      expect((await listMistakes(supabase, query)).status).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("maps database faults and an unreadable answer", async () => {
    const status = async (data: unknown, error: unknown) =>
      (await listMistakes(client(data, error).supabase, none)).status;
    expect(await status(null, { code: "42501" })).toBe(401);
    expect(await status(null, { message: "not_signed_in" })).toBe(401);
    expect(await status(null, { message: "boom" })).toBe(502);
    expect(await status({ items: "no" }, null)).toBe(502);
  });
});

describe("fetchMistakes", () => {
  const answer = (status: number, body: unknown) =>
    (async () =>
      new Response(JSON.stringify(body), { status })) as typeof fetch;

  it("reads a page, asking for the offset", async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ items: [item], total: 1 }));
    }) as unknown as typeof fetch;
    expect((await fetchMistakes(0, fetcher)).total).toBe(1);
    await fetchMistakes(20, fetcher);
    expect(urls).toEqual(["/api/mistakes", "/api/mistakes?offset=20"]);
  });

  it("carries the server's code, or says offline", async () => {
    await expect(
      fetchMistakes(0, answer(401, { error: "not_signed_in" })),
    ).rejects.toMatchObject({ code: "not_signed_in", status: 401 });
    await expect(fetchMistakes(0, answer(200, {}))).rejects.toMatchObject({
      code: "server_error",
    });
    await expect(
      fetchMistakes(0, (async () => {
        throw new Error("down");
      }) as typeof fetch),
    ).rejects.toMatchObject({ code: "offline" });
  });
});
