import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const layout = source("../app/layout.tsx");
const gate = source(
  "../components/accessibility/accessibility-preferences-gate.tsx",
);
const panel = source(
  "../components/accessibility/accessibility-preferences.tsx",
);

describe("accessibility preferences gate", () => {
  it("keeps the disclosure and its panel in the root, ready offline", () => {
    expect(layout).toContain("<AccessibilityPreferencesGate />");
    expect(layout).not.toContain(
      'from "@/components/accessibility/accessibility-preferences"',
    );
    expect(gate).toContain("<summary>Accessibility</summary>");
    expect(gate).toContain("<AccessibilityPreferencesPanel />");
    expect(gate).not.toContain('import("./accessibility-preferences")');
  });

  it("keeps test routes free of the floating accessibility control", () => {
    expect(gate).toContain('pathname === "/sample"');
    expect(gate).toContain('pathname === "/tests"');
    expect(gate).toContain('pathname.startsWith("/tests/")');
  });

  it("preserves the existing preference controls and storage behavior", () => {
    expect(panel).toContain(
      "loadAccessibilityPreferences(window.localStorage)",
    );
    expect(panel).toContain("saveAccessibilityPreferences(window.localStorage");
    expect(panel).toContain("aria-pressed={preferences.highContrast}");
    expect(panel).toContain('aria-live="polite"');
  });
});
