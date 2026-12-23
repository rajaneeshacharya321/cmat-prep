import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { contrast, readTokens } from "./contrast";

const css = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8");

const globals = css("app/globals.css");
const sample = css("components/test/sample-test.css");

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
});
