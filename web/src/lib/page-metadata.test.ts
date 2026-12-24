import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const appDir = fileURLToPath(new URL("../app", import.meta.url));

function findPages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return findPages(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

// Read as text: importing a page would pull in its whole component tree.
const pages = findPages(appDir).map((file) => {
  const source = readFileSync(file, "utf8");
  const folder = relative(appDir, dirname(file)).replaceAll("\\", "/");
  const block = source.match(/export const metadata\b[\s\S]*?\r?\n\}\)?;/)?.[0];
  return {
    route: `/${folder}`,
    title: block?.match(/\btitle:\s*(.+?),?\r?\n/)?.[1],
    noIndex: /\bnoIndex:\s*true\b|\bindex:\s*false\b/.test(block ?? ""),
  };
});

// The resume page is a second state of the sample test, so it keeps its title.
const sharesTitle = new Set(["/sample/resume"]);

const privateRoutes = [
  "/account",
  "/admin/stats",
  "/admin/notices",
  "/admin/tests",
  "/admin/reports",
  "/history",
  "/mistakes",
  "/tests",
  "/tests/[id]",
  "/sample",
  "/sample/resume",
  "/dashboard",
  "/sign-in",
  "/notices",
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("page titles", () => {
  it("finds the pages", () => {
    expect(pages.map((page) => page.route)).toContain("/");
    expect(pages.length).toBeGreaterThan(1);
  });

  // The home page takes its title from the root layout.
  it("gives every other page a title", () => {
    const untitled = pages.filter((p) => p.route !== "/" && !p.title);
    expect(untitled.map((p) => p.route)).toEqual([]);
  });

  it("does not repeat a title", () => {
    const titles = pages
      .filter((p) => p.title && !sharesTitle.has(p.route))
      .map((p) => p.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe("private page indexing", () => {
  it("marks every known student, admin and test route noindex", () => {
    const missing = privateRoutes.filter(
      (route) => !pages.find((page) => page.route === route)?.noIndex,
    );
    expect(missing).toEqual([]);
  });
});

describe("sitemap", () => {
  it("lists only real pages that search engines may index", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    vi.resetModules();
    const { default: sitemap } = await import("../app/sitemap");
    const { default: robots } = await import("../app/robots");

    const rules = [robots().rules].flat();
    const blocked = rules.flatMap((rule) => [rule.disallow ?? []].flat());
    const listed = sitemap().map((entry) => new URL(entry.url).pathname);

    expect(listed).toContain("/");
    for (const path of listed) {
      const page = pages.find((p) => p.route === path);
      expect(page, `${path} has no page`).toBeDefined();
      expect(page?.noIndex, `${path} is noindex`).toBe(false);
      expect(
        blocked.filter((prefix) => path.startsWith(prefix)),
        `${path} is blocked in robots`,
      ).toEqual([]);
    }
    // The first import of the app can pass 5 s when the whole suite is running.
  }, 30_000);
});
