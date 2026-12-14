import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings } from "./test-settings";

describe("test settings", () => {
  it("starts quiet: pencil and plane off, red pen on", () => {
    expect(defaultSettings).toEqual({ pencil: false, pen: true, plane: false });
    expect(parseSettings(null)).toEqual(defaultSettings);
  });

  it("keeps what was saved and fills the rest with the defaults", () => {
    expect(parseSettings('{"pencil":true}')).toEqual({
      pencil: true,
      pen: true,
      plane: false,
    });
    expect(parseSettings('{"pen":false,"plane":true}')).toEqual({
      pencil: false,
      pen: false,
      plane: true,
    });
  });

  it("ignores broken data and values of the wrong kind", () => {
    expect(parseSettings("{oops")).toEqual(defaultSettings);
    expect(parseSettings("null")).toEqual(defaultSettings);
    expect(parseSettings("[true]")).toEqual(defaultSettings);
    expect(parseSettings('{"pencil":"yes","pen":1}')).toEqual(defaultSettings);
  });
});
