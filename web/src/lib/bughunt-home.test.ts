import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

describe("sound choice across tabs", () => {
  it("follows a change made in another tab", async () => {
    let stored = "on";
    const page = new EventTarget();
    vi.stubGlobal(
      "window",
      Object.assign(page, { localStorage: { getItem: () => stored } }),
    );
    const { soundOn, watchSound } = await import("./sound");
    const notify = vi.fn();
    const stop = watchSound(notify);
    expect(soundOn()).toBe(true);

    stored = "off";
    page.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(soundOn()).toBe(false);

    stop();
    page.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
