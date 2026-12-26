export type TextSize = "small" | "default" | "large";

export type AccessibilityPreferences = {
  textSize: TextSize;
  highContrast: boolean;
};

export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  textSize: "default",
  highContrast: false,
};

export const ACCESSIBILITY_PREFERENCES_KEY = "cmat-accessibility-v1";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseAccessibilityPreferences(
  value: unknown,
): AccessibilityPreferences {
  if (!isRecord(value)) return DEFAULT_ACCESSIBILITY_PREFERENCES;

  return {
    textSize:
      value.textSize === "small" || value.textSize === "large"
        ? value.textSize
        : "default",
    highContrast: value.highContrast === true,
  };
}

export function loadAccessibilityPreferences(
  storage: Pick<Storage, "getItem">,
): AccessibilityPreferences {
  try {
    const raw = storage.getItem(ACCESSIBILITY_PREFERENCES_KEY);
    if (!raw) return DEFAULT_ACCESSIBILITY_PREFERENCES;
    return parseAccessibilityPreferences(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_ACCESSIBILITY_PREFERENCES;
  }
}

export function saveAccessibilityPreferences(
  storage: Pick<Storage, "setItem">,
  preferences: AccessibilityPreferences,
): boolean {
  try {
    storage.setItem(
      ACCESSIBILITY_PREFERENCES_KEY,
      JSON.stringify(parseAccessibilityPreferences(preferences)),
    );
    return true;
  } catch {
    return false;
  }
}
