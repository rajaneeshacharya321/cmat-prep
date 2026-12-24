// @vitest-environment node
// "Sign out" must end the session here even with Supabase out of reach (t393).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

describe("the Sign out button", () => {
  it("signs out this browser without needing the network", () => {
    const source = readFileSync(
      fileURLToPath(
        new URL("../components/entry/account-link.tsx", import.meta.url),
      ),
      "utf8",
    );
    expect(source).toContain('signOut({ scope: "local" })');
    expect(source).not.toContain("signOut()");
  });
});
