// Bug hunt (t224): text Postgres cannot read (a NUL character in a stem, say)
// came back to the editor as a 502 "server_error" instead of a 400.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { saveTest } from "./editor-api";

const failing = (code: string) =>
  ({
    rpc: async () => ({ data: null, error: { code, message: "x" } }),
  }) as unknown as SupabaseClient;

describe("a database data error while saving a test", () => {
  it.each(["22P05", "22021"])(
    "%s is the editor's input, not us",
    async (code) => {
      expect(await saveTest(failing(code), {})).toEqual({
        status: 400,
        body: { error: "bad_input" },
      });
    },
  );

  it("leaves other faults as server errors", async () => {
    expect((await saveTest(failing("53300"), {})).status).toBe(502);
  });
});
