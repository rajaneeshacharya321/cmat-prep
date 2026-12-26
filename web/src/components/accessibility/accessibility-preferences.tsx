"use client";

import { useEffect, useSyncExternalStore } from "react";

import {
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  loadAccessibilityPreferences,
  saveAccessibilityPreferences,
  type AccessibilityPreferences,
  type TextSize,
} from "@/lib/accessibility-preferences";

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
];

type Snapshot = {
  preferences: AccessibilityPreferences;
  message: string;
};

const DEFAULT_SNAPSHOT: Snapshot = {
  preferences: DEFAULT_ACCESSIBILITY_PREFERENCES,
  message: "",
};

let snapshot = DEFAULT_SNAPSHOT;
let initialized = false;
const listeners = new Set<() => void>();

function readPreferences() {
  try {
    return loadAccessibilityPreferences(window.localStorage);
  } catch {
    return DEFAULT_ACCESSIBILITY_PREFERENCES;
  }
}

function getSnapshot(): Snapshot {
  if (typeof window === "undefined") return DEFAULT_SNAPSHOT;
  if (!initialized) {
    snapshot = { preferences: readPreferences(), message: "" };
    initialized = true;
  }
  return snapshot;
}

function getServerSnapshot() {
  return DEFAULT_SNAPSHOT;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function handleStorageChange() {
  initialized = false;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", handleStorageChange);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorageChange);
  };
}

function updatePreferences(preferences: AccessibilityPreferences) {
  let saved = false;
  try {
    saved = saveAccessibilityPreferences(window.localStorage, preferences);
  } catch {
    // Changes still apply to this tab when browser storage is unavailable.
  }
  snapshot = {
    preferences,
    message: saved
      ? "Preferences saved on this device."
      : "Changes apply now, but this browser does not allow saving them.",
  };
  initialized = true;
  notify();
}

function applyPreferences(preferences: AccessibilityPreferences) {
  const root = document.documentElement;
  root.dataset.a11yTextSize = preferences.textSize;
  root.dataset.a11yContrast = preferences.highContrast ? "high" : "normal";
}

export function AccessibilityPreferencesPanel() {
  const { preferences, message } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    applyPreferences(preferences);
  }, [preferences]);

  return (
    <div className="a11y-preferences__panel">
      <fieldset>
        <legend>Text size</legend>
        <div className="a11y-preferences__sizes">
          {TEXT_SIZES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={preferences.textSize === value}
              onClick={() =>
                updatePreferences({ ...preferences, textSize: value })
              }
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="a11y-preferences__contrast">
        <span>High contrast</span>
        <button
          type="button"
          aria-pressed={preferences.highContrast}
          onClick={() =>
            updatePreferences({
              ...preferences,
              highContrast: !preferences.highContrast,
            })
          }
        >
          {preferences.highContrast ? "On" : "Off"}
        </button>
      </div>
      <p className="a11y-preferences__status" role="status" aria-live="polite">
        {message || "Preferences are stored on this device when available."}
      </p>
    </div>
  );
}
