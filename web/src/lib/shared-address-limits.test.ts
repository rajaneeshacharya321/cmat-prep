// A college lab shares one address: forty open tests must not limit each
// other (t511).
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/attempts-route", async (actual) => ({
  ...(await actual<typeof import("@/lib/attempts-route")>()),
  withStudent: async () => new Response("{}", { status: 200 }),
}));

import { GET } from "@/app/api/attempts/[id]/route";
import { guardStart } from "@/lib/attempts-route";

const request = new Request("http://localhost/api/attempts/x", {
  headers: { "x-forwarded-for": "203.0.113.7" },
});
const read = async (id: string) =>
  (await GET(request, { params: Promise.resolve({ id }) })).status;

describe("students behind one address", () => {
  it("each keep reading their own attempt", async () => {
    const statuses = new Set<number>();
    for (let student = 0; student < 40; student++) {
      for (let poll = 0; poll < 12; poll++) {
        statuses.add(await read(`attempt-${student}`));
      }
    }
    expect([...statuses]).toEqual([200]);
  });

  it("still limits one attempt read far too often", async () => {
    let last = 0;
    for (let i = 0; i < 121; i++) last = await read("runaway");
    expect(last).toBe(429);
  });

  it("can all start a test in the same minute", async () => {
    for (let student = 0; student < 100; student++) {
      const start = await guardStart(
        new Request("http://localhost/api/attempts", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.8" },
          body: "{}",
        }),
      );
      expect("body" in start).toBe(true);
    }
  });
});
