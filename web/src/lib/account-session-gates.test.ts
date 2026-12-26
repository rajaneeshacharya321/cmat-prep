import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const syncGate = source("../components/entry/account-sync-gate.tsx");
const linkGate = source("../components/entry/account-link-gate.tsx");
const railGate = source("../components/entry/account-rail-gate.tsx");
const layout = source("../app/layout.tsx");
const siteChrome = source("../components/look/site-chrome.tsx");
const sideRail = source("../components/look/side-rail.tsx");

describe("session-gated account client chunks", () => {
  it("loads the account synchronizer only after a session cookie appears", () => {
    expect(syncGate).toContain("whenSession(() =>");
    expect(syncGate).toContain('import("./account-sync")');
    expect(layout).toContain("<AccountSyncGate />");
    expect(layout).not.toContain('from "@/components/entry/account-sync"');
  });

  it("keeps a static guest sign-in link and defers interactive account state", () => {
    expect(linkGate).toContain("whenSession(() =>");
    expect(linkGate).toContain('import("./account-link")');
    expect(linkGate).toContain('href="/sign-in"');
    expect(linkGate).toContain("signInHref(window.location.pathname)");
    expect(linkGate).toContain("window.location.assign");
    expect(siteChrome).toContain('<AccountLinkGate className="tb-signin" />');
    expect(siteChrome).not.toContain('from "@/components/entry/account-link"');
  });

  it("loads the signed-in rail item only when a session exists", () => {
    expect(railGate).toContain("whenSession(() =>");
    expect(railGate).toContain('import("./account-rail-item")');
    expect(sideRail).toContain("<AccountRailGate />");
    expect(sideRail).not.toContain(
      'from "@/components/entry/account-rail-item"',
    );
  });
});
