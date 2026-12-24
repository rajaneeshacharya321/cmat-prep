import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { contrast, contrastOn, parseColor, readTokens } from "./contrast";

const css = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8");

const globals = css("app/globals.css");
const sample = css("components/test/sample-test.css");
const homeCss = css("components/home/home.css");
const entryCss = css("components/entry/entry.css");
const examCss = css("components/exam/exam.css");
const siteChromeCss = css("components/look/site-chrome.css");
const railCss = css("components/look/side-rail.css");

// [text token, background token]
const themePairs = [
  ["--foreground", "--background"],
  ["--card-foreground", "--card"],
  ["--popover-foreground", "--popover"],
  ["--primary-foreground", "--primary"],
  ["--secondary-foreground", "--secondary"],
  ["--accent-foreground", "--accent"],
  ["--muted-foreground", "--background"],
  ["--muted-foreground", "--muted"],
  ["--destructive", "--background"],
  ["--sidebar-foreground", "--sidebar"],
  ["--sidebar-primary-foreground", "--sidebar-primary"],
  ["--sidebar-accent-foreground", "--sidebar-accent"],
];

const paperPairs = [
  ["--ink", "--paper"],
  ["--pen", "--paper"],
  ["--gr", "--paper"],
];

// Pages with their own palettes. Each pair is [token or colour, token or colour].
const DARK = "@media (prefers-color-scheme: dark)";

function palette(file: string, selector: string) {
  const text = css(file);
  const light = readTokens(text, selector);
  const at = text.indexOf(DARK);
  const dark = at < 0 ? {} : readTokens(text.slice(at), selector);
  return { light, dark: { ...light, ...dark } };
}

function pick(tokens: Record<string, string>, pairs: string[][]) {
  const all = { ...tokens };
  for (const value of pairs.flat())
    if (value.startsWith("#")) all[value] = value;
  return all;
}

const homePairs = [
  ["--gr", "--paper"],
  ["--pen", "--paper"],
  ["--print", "--paper"],
  ["#6b665f", "--paper"], // name placeholder
  ["#1f3fbf", "--paper"], // typed name
  ["--gr", "#ffd84a"], // yellow buttons
  ["--paper", "--gr"], // dark buttons
  ["--gr", "#fff3cf"], // slip and gate cards
];

const deskPairs = [
  ["#1d1b18", "--paper"],
  ["--pen", "--paper"],
  ["--paper", "--gr"],
  ["--gr", "#ffd84a"],
  ["#25231f", "#ffe98a"], // exam date note
];

const railPairs = [
  ["--nav-ink", "--nav-bg"],
  ["--nav-hi", "--nav-bg"],
  ["#1d1b18", "--nav-ink"],
  ["#1d1b18", "--nav-hi"],
  ["#ff7a6b", "--nav-bg"], // clock running low
];

const check = (
  name: string,
  tokens: Record<string, string>,
  pairs: string[][],
) => lowPairs(name, pick(tokens, pairs), pairs);

// Pairs below 4.5:1 today. Colours need the owner's OK (docs/T-076-contrast.md).
const KNOWN_LOW: string[] = ["light --muted-foreground on --muted 4.34"];

function lowPairs(
  name: string,
  tokens: Record<string, string>,
  pairs: string[][],
) {
  return pairs
    .map(([fg, bg]) => {
      expect(tokens[fg], `${name} ${fg}`).toBeDefined();
      expect(tokens[bg], `${name} ${bg}`).toBeDefined();
      const ratio = contrast(tokens[fg], tokens[bg]);
      return { id: `${name} ${fg} on ${bg}`, ratio };
    })
    .filter(({ ratio }) => ratio < 4.5)
    .map(({ id, ratio }) => `${id} ${ratio.toFixed(2)}`);
}

describe("colour contrast (WCAG AA, normal text)", () => {
  it("computes the reference ratios", () => {
    expect(contrast("#000", "#fff")).toBeCloseTo(21, 5);
    expect(contrast("oklch(1 0 0)", "#ffffff")).toBeCloseTo(1, 2);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it("composites translucent colours over an explicit backdrop", () => {
    expect(contrastOn("#000", "#fff", "#fff")).toBeCloseTo(
      contrast("#000", "#fff"),
      6,
    );
    expect(contrastOn("oklch(1 0 0 / 10%)", "#000", "#fff")).toBeCloseTo(
      contrast("#1a1a1a", "#000"),
      1,
    );
    expect(contrastOn("#000", "oklch(0 0 0 / 50%)", "#fff")).toBeCloseTo(
      contrast("#000", "#808080"),
      1,
    );
    expect(
      contrastOn("oklch(1 0 0 / 10%)", "oklch(0 0 0 / 50%)", "#fff"),
    ).toBeCloseTo(contrast("#8c8c8c", "#808080"), 1);
  });

  it("parses modern and legacy CSS rgb/rgba colours", () => {
    expect(parseColor("rgb(255 253 247 / 78%)").a).toBeCloseTo(0.78, 6);
    expect(parseColor("rgb(255 253 247 / 0.78)").a).toBeCloseTo(0.78, 6);
    expect(parseColor("rgba(255, 253, 247, 0.78)").a).toBeCloseTo(0.78, 6);
    expect(parseColor("rgb(255, 253, 247)").a).toBe(1);

    const nav = readTokens(railCss, ":root");
    expect(
      contrastOn(nav["--nav-dim"], nav["--nav-bg"], nav["--nav-bg"]),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("requires an opaque backdrop for alpha compositing", () => {
    expect(() => contrastOn("#000", "#fff", "oklch(1 0 0 / 50%)")).toThrow(
      "Backdrop must be opaque",
    );
    expect(() => contrast("oklch(1 0 0 / 50%)", "#fff")).toThrow(
      "Only opaque colours are supported",
    );
  });

  it("has no new low-contrast pair", () => {
    const paper = readTokens(sample, ".ex");
    const exam = { ...paper, ...readTokens(sample, '.ex[data-view="exam"]') };
    const low = [
      ...lowPairs("light", readTokens(globals, ":root"), themePairs),
      ...lowPairs("dark", readTokens(globals, ".dark"), themePairs),
      ...lowPairs("sample", paper, paperPairs),
      ...lowPairs("sample exam view", exam, paperPairs),
    ];
    expect(low).toEqual(KNOWN_LOW);
  });

  it("passes on the home, entry, desk and side-rail palettes", () => {
    const home = palette("components/home/home.css", "body:has(.home)");
    const entry = palette("components/entry/entry.css", ".entry");
    const desk = palette("components/desk/desk.css", ".desk");
    const rail = readTokens(css("components/look/side-rail.css"), ":root");
    const onDesk = [["--ink", "--desk"]];
    const entryPairs = [...onDesk, ["--gr", "#fffdf7"]];
    const low = [
      ...check("home", home.light, [...homePairs, ...onDesk]),
      ...check("home dark", home.dark, onDesk),
      ...check("entry", entry.light, entryPairs),
      ...check("entry dark", entry.dark, entryPairs),
      ...check("desk", desk.light, [...deskPairs, ...onDesk]),
      ...check("desk dark bar", desk.dark, [["#fffdf7", "--desk"]]),
      ...check("rail", rail, railPairs),
    ];
    expect(low).toEqual([]);
  });

  it("keeps the main focus-visible outlines at 3:1 or better", () => {
    const home = palette("components/home/home.css", "body:has(.home)");
    const paper = readTokens(sample, ".ex");
    const light = readTokens(globals, ":root");
    const dark = readTokens(globals, ".dark");
    const rail = readTokens(railCss, ":root");
    const pairs = [
      ["home light", home.light["--ink"], home.light["--desk"]],
      ["home dark", home.dark["--ink"], home.dark["--desk"]],
      ["sample sheet", paper["--ink"], paper["--paper"]],
      ["exam light", light["--foreground"], light["--background"]],
      ["exam dark", dark["--foreground"], dark["--background"]],
      ["top bar", rail["--nav-hi"], rail["--nav-bg"]],
      ["side rail", rail["--nav-hi"], rail["--nav-bg"]],
    ] as const;

    for (const [name, outline, surface] of pairs) {
      expect(contrast(outline, surface), name).toBeGreaterThanOrEqual(3);
    }

    expect(homeCss).toMatch(
      /\.home :focus-visible\s*\{[^}]*outline:\s*3px solid var\(--ink\)/,
    );
    expect(sample).toMatch(
      /\.ex \.ex-palette button:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--ink\)/,
    );
    expect(examCss).toMatch(
      /\.xm-palette button:focus-visible\s*\{[^}]*outline:\s*4px dashed var\(--foreground\)/,
    );
    expect(siteChromeCss).toMatch(
      /\.tb :focus-visible\s*\{[^}]*outline:\s*2px solid var\(--nav-hi\)/,
    );
    expect(railCss).toMatch(
      /\.rail \.rail-item:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--nav-hi\)/,
    );
  });

  it("keeps the sign-in and home-slip focus outlines at 3:1 or better", () => {
    const entry = palette("components/entry/entry.css", ".entry");
    const home = palette("components/home/home.css", "body:has(.home)");
    const pairs = [
      ["entry light", entry.light["--ink"], entry.light["--desk"]],
      ["entry dark", entry.dark["--ink"], entry.dark["--desk"]],
      ["entry card", entry.light["--gr"], "#fffdf7"],
      ["home slip", home.light["--gr"], "#fff3cf"],
    ] as const;

    for (const [name, outline, surface] of pairs) {
      expect(contrast(outline, surface), name).toBeGreaterThanOrEqual(3);
    }

    expect(entryCss).toMatch(
      /\.entry :focus-visible\s*\{[^}]*outline:\s*3px solid var\(--ink\)/,
    );
    expect(entryCss).toMatch(
      /\.entry \.entry-card :focus-visible\s*\{[^}]*outline-color:\s*var\(--gr\)/,
    );
    expect(entryCss).toMatch(
      /\.home \.slip :focus-visible\s*\{[^}]*outline-color:\s*var\(--gr\)/,
    );
  });
});
