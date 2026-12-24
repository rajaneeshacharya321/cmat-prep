import { describe, expect, it, vi } from "vitest";

const { createBrowserClient } = vi.hoisted(() => ({
  createBrowserClient: vi.fn((...args: unknown[]) => args),
}));
vi.mock("@supabase/ssr", () => ({ createBrowserClient }));

import { timedFetch } from "../timed-fetch";
import { createBrowserAuthClient } from "./browser";

describe("createBrowserAuthClient", () => {
  it("gives every request a time limit", () => {
    createBrowserAuthClient({ url: "https://x.supabase.co", key: "pk" });
    expect(createBrowserClient.mock.calls[0]?.[2]).toMatchObject({
      global: { fetch: timedFetch },
    });
  });
});
