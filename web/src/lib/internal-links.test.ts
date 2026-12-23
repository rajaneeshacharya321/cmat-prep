// Every internal link written in the source must lead to a page, a route or a
// public file (part of T-028: no dead links before launch). Only links written
// as plain text are checked; links built from variables are not.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));
const publicDir = fileURLToPath(new URL("../../public", import.meta.url));

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" }).map((name) =>
    name.replaceAll("\\", "/"),
  );
}

// "(group)/about/page.tsx" serves /about; "[id]" matches any one part.
const routes = filesIn(join(src, "app"))
  .filter((name) => /(^|\/)(page\.tsx|route\.ts)$/.test(name))
  .map((name) => {
    const parts = name
      .split("/")
      .slice(0, -1)
      .filter((part) => !part.startsWith("("))
      .map((part) =>
        part.startsWith("[")
          ? "[^/]+"
          : part.replace(/[.*+?^${}()|\\]/g, "\\$&"),
      );
    return new RegExp(`^/${parts.join("/")}$`);
  });

const publicFiles = new Set(filesIn(publicDir).map((name) => `/${name}`));

// href="/x", href={"/x"}, href: "/x", push("/x"), redirect("/x")
const LINK =
  /(?:href\s*(?:=\s*\{?|:)\s*|(?:push|replace|redirect)\(\s*)["'](\/(?!\/)[^"']*)["']/g;

const links = filesIn(src)
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .flatMap((file) =>
    [...readFileSync(join(src, file), "utf8").matchAll(LINK)].map((match) => ({
      file,
      link: match[1],
    })),
  );

describe("internal links", () => {
  it("finds links to check", () => {
    expect(links.length).toBeGreaterThan(0);
  });

  it("all lead somewhere", () => {
    const dead = links.filter(({ link }) => {
      const path = link.split(/[?#]/)[0].replace(/(?<=.)\/$/, "");
      return !publicFiles.has(path) && !routes.some((r) => r.test(path));
    });
    expect(dead).toEqual([]);
  });
});
