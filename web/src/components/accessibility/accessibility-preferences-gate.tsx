"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import {
  DEFAULT_ACCESSIBILITY_PREFERENCES,
  loadAccessibilityPreferences,
} from "@/lib/accessibility-preferences";

// Imported up front: loaded on first opening it saved under 1 KB, and the
// disclosure then stayed empty without a connection.
import { AccessibilityPreferencesPanel } from "./accessibility-preferences";
import "./accessibility-preferences.css";

// Saved choices apply on every page, also where the control is not shown.
function applySaved() {
  let saved = DEFAULT_ACCESSIBILITY_PREFERENCES;
  try {
    saved = loadAccessibilityPreferences(window.localStorage);
  } catch {
    // Storage is blocked: the defaults stand.
  }
  document.documentElement.dataset.a11yTextSize = saved.textSize;
  document.documentElement.dataset.a11yContrast = saved.highContrast
    ? "high"
    : "normal";
}

export function AccessibilityPreferencesGate() {
  const pathname = usePathname();

  useEffect(() => {
    applySaved();
    window.addEventListener("storage", applySaved);
    return () => window.removeEventListener("storage", applySaved);
  }, []);

  if (
    pathname === "/sample" ||
    pathname === "/tests" ||
    pathname.startsWith("/tests/")
  ) {
    return null;
  }

  return (
    <div role="region" aria-label="Accessibility preferences">
      <details className="a11y-preferences" aria-label="Accessibility settings">
        <summary>Accessibility</summary>
        <AccessibilityPreferencesPanel />
      </details>
    </div>
  );
}
