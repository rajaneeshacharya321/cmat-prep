import { describe, expect, it } from "vitest";

import { watchMissingFunctions } from "./missing-function";

const client = (error: { code: string } | null) => ({
  answer: { data: null, error },
  async rpc() {
    return this.answer;
  },
});

describe("watchMissingFunctions", () => {
  it.each(["PGRST202", "PGRST204", "PGRST205", "42883", "42P01", "42703"])(
    "notices a missing schema object (%s)",
    async (code) => {
      const supabase = client({ code });
      const missing = watchMissingFunctions(supabase);
      expect(missing()).toBe(false);
      expect(await supabase.rpc()).toBe(supabase.answer);
      expect(missing()).toBe(true);
    },
  );

  it("leaves other answers alone", async () => {
    for (const error of [null, { code: "42501" }, { code: "XX000" }]) {
      const supabase = client(error);
      const missing = watchMissingFunctions(supabase);
      await supabase.rpc();
      expect(missing()).toBe(false);
    }
  });

  it("reports each failed call to the listener", async () => {
    const seen: string[] = [];
    const supabase = client({ code: "XX000" });
    watchMissingFunctions(supabase, (_name, error) =>
      seen.push(`${error.code}`),
    );
    await supabase.rpc();
    expect(seen).toEqual(["XX000"]);
  });

  it("accepts a client with no rpc", () => {
    expect(watchMissingFunctions({})()).toBe(false);
  });
});
