import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

const web = path.resolve(__dirname, "../..");

describe("web app manifest", () => {
  const data = manifest();

  it("has what a browser needs to offer installing", () => {
    expect(data.name).toBeTruthy();
    expect(data.display).toBe("standalone");
    const sizes = data.icons?.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("points at icon files that exist with the declared size", () => {
    for (const icon of data.icons ?? []) {
      const file = path.join(web, "public", icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      // A PNG keeps its width and height at bytes 16 and 20.
      const png = readFileSync(file);
      const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
      expect(size, icon.src).toBe(icon.sizes);
    }
  });

  it("opens on a page that exists", () => {
    const page = path.join(web, "src/app", data.start_url ?? "", "page.tsx");
    expect(existsSync(page)).toBe(true);
  });
});
