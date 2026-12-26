// Reading one attempt has a limit too (T-185).
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/attempts/[id]/route";

afterEach(() => vi.unstubAllEnvs());

const read = (address: string, id = "x") =>
  GET(
    new Request(`https://cmat.test/api/attempts/${id}`, {
      headers: { "x-forwarded-for": address },
    }),
    { params: Promise.resolve({ id }) },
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

  it("allows a college lab's 20 students to poll 12 times per minute behind one IP", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (let student = 0; student < 20; student += 1) {
      for (let poll = 0; poll < 12; poll += 1) {
        const response = await read("10.0.0.20", `attempt-${student}`);
        // 503 means the limiter allowed the read and the route then found
        // accounts disabled. A 429 here would be a false lab-wide throttle.
        expect(response.status).toBe(503);
      }
    }
  });

  it("keeps each attempt's 120/minute limit independent behind the same IP", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (let i = 0; i < 120; i += 1) {
      expect((await read("10.0.0.21", "attempt-a")).status).toBe(503);
    }
    expect((await read("10.0.0.21", "attempt-a")).status).toBe(429);
    expect((await read("10.0.0.21", "attempt-b")).status).toBe(503);
  });

  it("retains a bounded 3000/minute aggregate ceiling for one shared IP", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (let student = 0; student < 25; student += 1) {
      for (let poll = 0; poll < 120; poll += 1) {
        expect((await read("10.0.0.22", `lab-attempt-${student}`)).status).toBe(
          503,
        );
      }
    }
    expect((await read("10.0.0.22", "another-attempt")).status).toBe(429);
  });
});
