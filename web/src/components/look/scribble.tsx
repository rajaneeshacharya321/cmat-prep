import { scribblePath } from "@/lib/scribble";

import "./scribble.css";

// A bubble filled by hand (D-039): pencil strokes that draw themselves. The
// strokes come from the seed (lib/scribble.ts), so every fill is a little
// different and a re-render with the same seed does not redraw it.
export function Scribble({ seed }: { seed: number }) {
  return (
    <svg className="scrib" viewBox="0 0 24 24" aria-hidden="true">
      <path pathLength={100} d={scribblePath(seed)} />
    </svg>
  );
}
