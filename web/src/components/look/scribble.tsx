import "./scribble.css";

// A bubble filled by hand (D-039): pencil strokes that draw themselves.
export function Scribble({ seed }: { seed: number }) {
  return (
    <svg className="scrib" viewBox="0 0 24 24" aria-hidden="true">
      <path
        pathLength={100}
        transform={`rotate(${((seed * 37) % 50) - 25} 12 12)`}
        d="M8 4L16 5L4.5 7.5L19.5 8L3 11L21 10.5L2.5 14L21.5 13.5L4 17L20 16L7.5 19.5L16 19"
      />
    </svg>
  );
}
