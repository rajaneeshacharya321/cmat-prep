import { describe, expect, it } from "vitest";

import { watchMissingFunctions } from "./missing-function";

const client = (error: { code: string } | null) => ({
  answer: { data: null, error },
  async rpc() {
    return this.answer;
  },
});

describe("watchMissingFunctions", () => {
  it("notices a function the database does not have", async () => {
    const supabase = client({ code: "PGRST202" });
    const missing = watchMissingFunctions(supabase);
    expect(missing()).toBe(false);
    expect(await supabase.rpc()).toBe(supabase.answer);
    expect(missing()).toBe(true);
  });

  it("leaves other answers alone", async () => {
    for (const error of [null, { code: "42501" }]) {
      const supabase = client(error);
      const missing = watchMissingFunctions(supabase);
      await supabase.rpc();
      expect(missing()).toBe(false);
    }
  });

  it("accepts a client with no rpc", () => {
    expect(watchMissingFunctions({})()).toBe(false);
  });
});
