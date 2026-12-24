import { describe, expect, it } from "vitest";

import { dbHealth } from "./db-health";

const ask = (error: { code?: string; message?: string } | null) => {
  const calls: string[] = [];
  const supabase = {
    rpc: async (name: string) => {
      calls.push(name);
      return { data: error ? null : [], error };
    },
  } as unknown as Parameters<typeof dbHealth>[0];
  return dbHealth(supabase).then((result) => ({ ...result, calls }));
};

describe("database health", () => {
  it("says ok after one public call", async () => {
    expect(await ask(null)).toEqual({
      status: 200,
      body: { db: "ok" },
      calls: ["list_notices"],
    });
  });

  it("names missing migrations apart from a database that does not answer", async () => {
    expect(await ask({ code: "PGRST202" })).toMatchObject({
      status: 503,
      body: { db: "not_set_up" },
    });
    expect(
      await ask({ message: "connect ECONNREFUSED 10.0.0.1" }),
    ).toMatchObject({ status: 503, body: { db: "down" } });
  });
});
