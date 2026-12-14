"use client";

import { savePlay } from "@/lib/motion";
import { saveSetting, type TestSettings } from "@/lib/test-settings";

const ROWS = [
  {
    name: "pencil",
    label: "Flying pencil",
    hint: "A pencil flies to each bubble you fill.",
  },
  {
    name: "pen",
    label: "Red pen check",
    hint: "A red pen ticks and crosses your sheet after you submit.",
  },
  {
    name: "plane",
    label: "Paper plane",
    hint: "A paper plane crosses the screen now and then. Catch it for a note.",
  },
] as const;

// The switches of the test screen (T-125, D-039), each remembered in this
// browser. Devices that ask for less motion also get the animation switch (D-028).
export function TestSettingsMenu({
  settings,
  calm,
  play,
}: {
  settings: TestSettings;
  calm: boolean;
  play: boolean;
}) {
  return (
    <details className="ex-settings">
      <summary>Settings</summary>
      <div className="ex-menu">
        {calm && (
          <label>
            <input
              type="checkbox"
              checked={play}
              onChange={(event) => savePlay(event.target.checked)}
            />
            <span>
              Animations
              <small>
                Your device asks for less motion. Switch this on to see the
                show.
              </small>
            </span>
          </label>
        )}
        {ROWS.map((row) => (
          <label key={row.name}>
            <input
              type="checkbox"
              checked={settings[row.name]}
              onChange={(event) => saveSetting(row.name, event.target.checked)}
            />
            <span>
              {row.label}
              <small>{row.hint}</small>
            </span>
          </label>
        ))}
      </div>
    </details>
  );
}
