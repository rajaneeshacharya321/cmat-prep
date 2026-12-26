import { describe, expect, it } from "vitest";

import {
  ACCESSIBILITY_PREFERENCES_KEY,
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  loadAccessibilityPreferences,
  parseAccessibilityPreferences,
  saveAccessibilityPreferences,
} from "./accessibility-preferences";

function memoryStorage(initial?: string) {
  let value = initial ?? null;
  return {
    getItem: (key: string) =>
      key === ACCESSIBILITY_PREFERENCES_KEY ? value : null,
    setItem: (key: string, next: string) => {
      if (key === ACCESSIBILITY_PREFERENCES_KEY) value = next;
    },
  };
}

describe("accessibility preferences", () => {
  it("uses the default settings for missing or malformed values", () => {
    expect(loadAccessibilityPreferences(memoryStorage())).toEqual(
      DEFAULT_ACCESSIBILITY_PREFERENCES,
    );
    expect(loadAccessibilityPreferences(memoryStorage("not json"))).toEqual(
      DEFAULT_ACCESSIBILITY_PREFERENCES,
    );
  });

  it("validates individual values and falls back for unknown options", () => {
    expect(
      parseAccessibilityPreferences({ textSize: "huge", highContrast: "yes" }),
    ).toEqual(DEFAULT_ACCESSIBILITY_PREFERENCES);
    expect(
      parseAccessibilityPreferences({ textSize: "large", highContrast: true }),
    ).toEqual({ textSize: "large", highContrast: true });
  });

  it("saves and reloads the selected settings", () => {
    const storage = memoryStorage();
    const selected = { textSize: "small" as const, highContrast: true };

    expect(saveAccessibilityPreferences(storage, selected)).toBe(true);
    expect(loadAccessibilityPreferences(storage)).toEqual(selected);
  });

  it("fails safely when browser storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };

    expect(loadAccessibilityPreferences(blocked)).toEqual(
      DEFAULT_ACCESSIBILITY_PREFERENCES,
    );
    expect(
      saveAccessibilityPreferences(blocked, DEFAULT_ACCESSIBILITY_PREFERENCES),
    ).toBe(false);
  });
});
