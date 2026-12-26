import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const component = readFileSync(
  fileURLToPath(
    new URL("../components/desk/server-progress-card.tsx", import.meta.url),
  ),
  "utf8",
);
const desk = readFileSync(
  fileURLToPath(new URL("../components/desk/desk.tsx", import.meta.url)),
  "utf8",
);

describe("server-backed desk progress", () => {
  it("is hidden until the account session is known to be signed in", () => {
    expect(component).toContain("const signedIn = useSignedIn();");
    expect(component).toContain("if (!signedIn) return null;");
  });

  it("renders a labelled section and the server's right, wrong and blank counts", () => {
    expect(component).toContain('data-card="server-progress"');
    expect(component).toContain('aria-labelledby="desk-server-progress"');
    expect(component).toContain("section.correct");
    expect(component).toContain("section.wrong");
    expect(component).toContain("section.blank");
    expect(component).toContain("section.recentCorrect");
    expect(component).toContain("progress.timing.averageSeconds");
    expect(component).toContain("timing.averageSeconds");
    expect(component).toContain("No question timing recorded");
  });

  it("keeps the server progress card separate from browser-local guest cards", () => {
    expect(desk).toContain("<WeakCard sheets={sheets} />");
    expect(desk).toContain("<ServerProgressCard />");
    expect(desk).toContain("<SheetsCard sheets={sheets} now={now} />");
  });
});
