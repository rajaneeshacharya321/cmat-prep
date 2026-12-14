// What a student can switch on the test screen (T-125, D-039), remembered in
// this browser. The screen is quiet until they ask for more: the flying pencil
// and the paper plane are off, the red pen check is on.
export type TestSettings = {
  // A pencil flies to each bubble you fill.
  pencil: boolean;
  // The red pen ticks and crosses the sheet after you submit.
  pen: boolean;
  // A paper plane crosses the screen now and then.
  plane: boolean;
};

export const defaultSettings: TestSettings = {
  pencil: false,
  pen: true,
  plane: false,
};

export const SETTINGS_KEY = "cmat-test-settings";

// Whatever is missing, broken or of the wrong kind falls back to the default.
export function parseSettings(raw: string | null): TestSettings {
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (typeof saved !== "object" || saved === null) return defaultSettings;
    const record = saved as Record<string, unknown>;
    const pick = (name: keyof TestSettings) => {
      const value = record[name];
      return typeof value === "boolean" ? value : defaultSettings[name];
    };
    return { pencil: pick("pencil"), pen: pick("pen"), plane: pick("plane") };
  } catch {
    return defaultSettings;
  }
}

const watchers = new Set<() => void>();
let current: TestSettings | null = null;

// The same object until something changes, as useSyncExternalStore needs.
export function readSettings(): TestSettings {
  if (current === null) {
    try {
      current = parseSettings(window.localStorage.getItem(SETTINGS_KEY));
    } catch {
      current = defaultSettings;
    }
  }
  return current;
}

export function saveSetting<N extends keyof TestSettings>(
  name: N,
  value: TestSettings[N],
) {
  current = { ...readSettings(), [name]: value };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    // Storage is blocked: the choice lasts until the tab closes.
  }
  watchers.forEach((notify) => notify());
}

export function watchSettings(notify: () => void) {
  function onStorage(event: StorageEvent) {
    // Another tab changed them (a null key means the storage was cleared).
    if (event.key !== null && event.key !== SETTINGS_KEY) return;
    current = null;
    notify();
  }
  watchers.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    watchers.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}
