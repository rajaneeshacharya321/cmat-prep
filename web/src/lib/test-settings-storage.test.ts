import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("settings storage", () => {
  it("keeps choices in memory when storage is blocked", async () => {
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
    const settings = await import("./test-settings");
    expect(settings.readSettings()).toEqual(settings.defaultSettings);
    settings.saveSetting("pencil", true);
    expect(settings.readSettings().pencil).toBe(true);
  });

  it("refreshes on another tab's storage event and unsubscribes", async () => {
    const storage = new Map<string, string>();
    const listeners = new Set<(event: { key: string | null }) => void>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
      addEventListener: (
        _: string,
        fn: (event: { key: string | null }) => void,
      ) => listeners.add(fn),
      removeEventListener: (
        _: string,
        fn: (event: { key: string | null }) => void,
      ) => listeners.delete(fn),
    });
    const settings = await import("./test-settings");
    const notify = vi.fn();
    const stop = settings.watchSettings(notify);
    expect(settings.readSettings().pen).toBe(true);
    storage.set(settings.SETTINGS_KEY, '{"pen":false}');
    for (const fn of listeners) fn({ key: "unrelated" });
    expect(notify).not.toHaveBeenCalled();
    for (const fn of listeners) fn({ key: settings.SETTINGS_KEY });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(settings.readSettings().pen).toBe(false);
    storage.clear();
    for (const fn of listeners) fn({ key: null });
    expect(settings.readSettings()).toEqual(settings.defaultSettings);
    stop();
    expect(listeners.size).toBe(0);
  });
});
