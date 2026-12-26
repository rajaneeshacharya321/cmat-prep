import { describe, expect, it } from "vitest";

import { metadata } from "./page";

describe("practice route metadata", () => {
  it("stays out of search indexes until reviewed content is available", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
