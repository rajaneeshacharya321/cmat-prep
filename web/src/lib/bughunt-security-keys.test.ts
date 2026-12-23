import { describe, expect, it } from "vitest";

import { authCookies, readAuthConfig } from "./supabase/config";
import { isSecretKey } from "./supabase/public-key";

const jwt = (role: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;

describe("the public Supabase key", () => {
  it("is never a secret or service_role key", () => {
    expect(isSecretKey("sb_secret_abc123")).toBe(true);
    expect(isSecretKey(jwt("service_role"))).toBe(true);
    expect(isSecretKey("sb_publishable_abc123")).toBe(false);
    expect(isSecretKey(jwt("anon"))).toBe(false);
    expect(isSecretKey("not.a.jwt")).toBe(false);
  });

  it("leaves accounts off when a secret key is given", () => {
    const url = "https://x.supabase.co";
    expect(readAuthConfig({ url, key: "sb_secret_abc" })).toBeNull();
  });
});

describe("session cookies", () => {
  it("travel only over https on the live site", () => {
    expect(authCookies("production")).toEqual({ secure: true });
    expect(authCookies("development")).toEqual({ secure: false });
  });
});
