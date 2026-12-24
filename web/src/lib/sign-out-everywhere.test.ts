import { describe, expect, it, vi } from "vitest";

import { signOutEverywhere } from "./sign-out-everywhere";

const withError = (error: unknown) => {
  const signOut = vi.fn().mockResolvedValue({ error });
  return { signOut, load: async () => ({ auth: { signOut } }) };
};

describe("signOutEverywhere", () => {
  it("ends every session, not only this browser's", async () => {
    const { signOut, load } = withError(null);
    expect(await signOutEverywhere(load)).toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("says so when Supabase refused", async () => {
    expect(await signOutEverywhere(withError({ status: 500 }).load)).toBe(
      false,
    );
  });

  it("says so when the library did not load", async () => {
    const load = () => Promise.reject(new Error("offline"));
    expect(await signOutEverywhere(load)).toBe(false);
  });
});
