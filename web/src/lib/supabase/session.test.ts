import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { hasSessionCookie } from "./session";

describe("hasSessionCookie", () => {
  it("finds a session, whole or split into parts", () => {
    expect(hasSessionCookie("sb-abcd-auth-token=base64-x")).toBe(true);
    expect(hasSessionCookie("theme=dark; sb-abcd-auth-token.0=x")).toBe(true);
    expect(hasSessionCookie("sb-127-auth-token.1=x; a=b")).toBe(true);
  });

  it("does not count a half-done sign-in or other cookies", () => {
    expect(hasSessionCookie("")).toBe(false);
    expect(hasSessionCookie("sb-abcd-auth-token-code-verifier=x")).toBe(false);
    expect(hasSessionCookie("note=sb-abcd-auth-token=x")).toBe(false);
    expect(hasSessionCookie("auth-token=x")).toBe(false);
  });
});

// A static import would put the whole library back on every page.
describe("browser components", () => {
  it("load the Supabase client only when needed", () => {
    const src = join(__dirname, "..", "..");
    const offenders = readdirSync(join(src, "components"), {
      recursive: true,
      encoding: "utf8",
    })
      .concat(join("..", "lib", "supabase", "use-signed-in.ts"))
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) =>
        /from "(@\/lib\/supabase\/browser|\.\/browser|@supabase\/ssr)"/.test(
          readFileSync(join(src, "components", file), "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
