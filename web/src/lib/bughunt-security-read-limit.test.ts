// Reading one attempt has a limit too (T-185).
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/attempts/[id]/route";

afterEach(() => vi.unstubAllEnvs());

const read = (address: string) =>
  GET(
    new Request("https://cmat.test/api/attempts/x", {
      headers: { "x-forwarded-for": address },
    }),
    { params: Promise.resolve({ id: "x" }) },
  );

describe("GET /api/attempts/[id]", () => {
  it("answers 429 past 120 a minute from one address only", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (let i = 0; i < 120; i += 1) {
      expect((await read("10.0.0.1")).status).toBe(503);
    }
    const over = await read("10.0.0.1");
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).not.toBeNull();
    expect((await read("10.0.0.2")).status).toBe(503);
  });
});
