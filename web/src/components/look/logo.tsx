import Link from "next/link";

import { brand } from "@/lib/brand";

// The mark and the name, linking home. Styled by the page that holds it
// (.logo inside .home or .ex).
export function Logo({ prefetch }: { prefetch?: boolean } = {}) {
  return (
    <Link className="logo" href="/" prefetch={prefetch}>
      {/* A pencilled answer bubble with a teacher's red tick: no letters, so a new name keeps it. */}
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="22"
          cy="27"
          r="18"
          fill="#fffdf7"
          stroke="#1d1b18"
          strokeWidth="3.5"
        />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 24l9 10L42 7" stroke="#fffdf7" strokeWidth="10" />
          <path d="M14 24l9 10L42 7" stroke="#c81e1e" strokeWidth="5" />
        </g>
      </svg>
      <span>{brand.name.split(" ")[0]}</span>
      <em>{brand.name.split(" ").slice(1).join(" ")}</em>
    </Link>
  );
}
