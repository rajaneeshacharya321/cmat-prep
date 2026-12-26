import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const gate = readFileSync(
  fileURLToPath(
    new URL(
      "../components/accessibility/accessibility-preferences-gate.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const panel = readFileSync(
  fileURLToPath(
    new URL(
      "../components/accessibility/accessibility-preferences.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);

describe("accessibility preferences landmark", () => {
  it("places the disclosure and its controls inside a named region", () => {
    expect(gate).toContain('className="a11y-preferences"');
    expect(gate).toContain("<summary>Accessibility</summary>");
    expect(gate).toContain(
      '<div role="region" aria-label="Accessibility preferences">',
    );
    expect(panel).toContain('className="a11y-preferences__panel"');
    expect(panel).toContain("<fieldset>");
  });
});
