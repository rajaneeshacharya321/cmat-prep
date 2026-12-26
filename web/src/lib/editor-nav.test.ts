import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const src = join(__dirname, "..");
const admin = join(src, "app", "admin");
const screens = readdirSync(admin).filter((name) =>
  existsSync(join(admin, name, "page.tsx")),
);

describe("editor screens", () => {
  const nav = readFileSync(
    join(src, "components", "editor", "editor-nav.tsx"),
    "utf8",
  );

  it.each(screens)(
    "/admin/%s is in the menu, shows it and is noindex",
    (name) => {
      const page = readFileSync(join(admin, name, "page.tsx"), "utf8");
      expect(nav).toContain(`href: "/admin/${name}"`);
      expect(page).toContain(`<EditorNav current="/admin/${name}" />`);
      expect(page).toContain("index: false");
    },
  );
});
