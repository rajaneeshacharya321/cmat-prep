import { describe, expect, it } from "vitest";

import { demoGroups } from "./home-demo";
import { moreSample } from "./sample-questions";

const extra = moreSample.flat();
const all = [...demoGroups.flat(), ...extra];

describe("extra sample questions", () => {
  it("gives every question four different options and a valid answer", () => {
    for (const { options, answer, prompt } of extra) {
      expect(new Set(options.map((o) => o.trim())).size, prompt).toBe(4);
      expect(options[answer], prompt).toBeTruthy();
    }
  });

  it("names a category, a prompt and an explanation for every question", () => {
    for (const { category, prompt, note } of extra) {
      expect(category.trim()).not.toBe("");
      expect(prompt.trim()).not.toBe("");
      expect(note.trim(), prompt).not.toBe("");
    }
  });

  it("never asks the same thing twice, the home page questions included", () => {
    const prompts = all.map((q) => q.prompt.trim().toLowerCase());
    const repeated = prompts.filter((p, i) => prompts.indexOf(p) !== i);
    expect(repeated).toEqual([]);
  });
});
