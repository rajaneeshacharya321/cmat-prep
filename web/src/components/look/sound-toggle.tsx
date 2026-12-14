"use client";

import { useSyncExternalStore } from "react";

import { playSound, setSound, soundOn, watchSound } from "@/lib/sound";

// The round speaker button. Styled by the page that holds it (.sound inside
// .home or .ex).
export function SoundToggle() {
  const on = useSyncExternalStore(watchSound, soundOn, () => true);
  return (
    <button
      type="button"
      className="sound"
      aria-label="Sound"
      aria-pressed={on}
      title={on ? "Sound is on" : "Sound is off"}
      onClick={() => {
        setSound(!on);
        playSound("chime");
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 9h4l6-5v16l-6-5H3Z" />
        {on ? (
          <path className="waves" d="M16 8.5q3 3.5 0 7M19 5.5q5 6.5 0 13" />
        ) : (
          <path className="waves" d="m16 9 6 6m0-6-6 6" />
        )}
      </svg>
    </button>
  );
}
