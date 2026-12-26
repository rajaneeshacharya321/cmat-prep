import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(
    new URL("../components/exam/question-actions.tsx", import.meta.url),
  ),
  "utf8",
);

describe("question action disclosure rendering", () => {
  it("mounts the report form only while its native disclosure is open", () => {
    const disclosure = source.slice(source.indexOf("<details onToggle="));
    const lazyBody = disclosure.slice(disclosure.indexOf("{reportOpen ? ("));

    expect(source).toContain("Save question");
    expect(source.indexOf("Save question")).toBeLessThan(
      source.indexOf("<details onToggle="),
    );
    expect(source).toContain("const [action, setAction] = useState<{");
    expect(source).toContain("const { kind, note, busy, message } = action;");
    expect(lazyBody).toContain("value={kind}");
    expect(lazyBody).toContain("value={note}");
    expect(disclosure).toContain(
      "onToggle={(event) => setReportOpen(event.currentTarget.open)}",
    );
    expect(lazyBody).toContain("<select");
    expect(lazyBody).toContain("<input");
    expect(lazyBody).toContain("Send report");
    expect(source).toContain('<p role="status">{message}</p>');
    expect(source).not.toContain("{message ? <p");
  });
});
