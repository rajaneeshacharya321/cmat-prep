import { afterEach, describe, expect, it, vi } from "vitest";

import { historyDay } from "./history-dates";

afterEach(() => vi.unstubAllEnvs());

describe("dates on the history page", () => {
  it.each(["America/Los_Angeles", "Asia/Kathmandu", "Pacific/Auckland"])(
    "shows an activity day as written in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);
      expect(historyDay("2026-12-24")).toBe("24 Dec 2026");
    },
  );

  it("shows a moment in the browser's own zone", () => {
    vi.stubEnv("TZ", "Asia/Kathmandu");
    expect(historyDay("2026-12-23T20:00:00Z")).toBe("24 Dec 2026");
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(historyDay("2026-12-23T20:00:00Z")).toBe("23 Dec 2026");
  });
});
