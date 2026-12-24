import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("animation preference", () => {
  it("defaults to playing and remembers an explicit quiet choice", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    });
    const motion = await import("./motion");
    expect(motion.readPlay()).toBe(true);
    motion.savePlay(false);
    expect(storage.get("cmat-play-animations")).toBe("no");
    expect(motion.readPlay()).toBe(false);
    vi.resetModules();
    const reloaded = await import("./motion");
    expect(reloaded.readPlay()).toBe(false);
    reloaded.savePlay(true);
    expect(storage.get("cmat-play-animations")).toBe("yes");
  });

  it("keeps a choice in memory when storage is blocked", async () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("blocked");
        },
      },
    });
    const motion = await import("./motion");
    expect(motion.readPlay()).toBe(true);
    motion.savePlay(false);
    expect(motion.readPlay()).toBe(false);
  });
});
