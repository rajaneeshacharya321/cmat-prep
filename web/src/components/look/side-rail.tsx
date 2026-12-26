import {
  BookOpen,
  ClipboardList,
  House,
  LayoutDashboard,
  LogOut,
  Pencil,
  Timer,
} from "lucide-react";
import Link from "next/link";

import { AccountRailGate } from "@/components/entry/account-rail-gate";

import "./side-rail.css";
import "./top-bar.css";

export type RailPlace =
  "home" | "sample" | "desk" | "sign-in" | "guide" | "tests" | "practice";

// The side half of the L-shaped nav (D-047); the top bar is the other half.
// Plain on purpose: a solid dark rail under the bar, fixed to the left edge, so
// a page keeps its own centre and the scan camera still sees a centred sheet.
export function SideRail({
  current,
  mode,
  open = true,
  id,
}: {
  current: RailPlace;
  // Pages with the shared bar (site-chrome.tsx): "page" keeps the page clear of
  // the rail, "test" makes the rail a menu that holds Exit test and is shut
  // until it is opened. The home page passes neither.
  mode?: "page" | "test";
  open?: boolean;
  id?: string;
}) {
  const here = (place: RailPlace) => (current === place ? "page" : undefined);
  if (mode === "test") {
    return (
      <nav
        className="rail"
        id={id}
        data-mode="test"
        data-open={open}
        aria-label="Test menu"
      >
        <Link className="rail-item rail-exit" href="/" prefetch={false}>
          <LogOut aria-hidden="true" />
          Exit test
        </Link>
        <p className="rail-note">Ticked answers stay on this device.</p>
      </nav>
    );
  }
  return (
    <nav className="rail" id={id} data-mode={mode} aria-label="Sections">
      <Link
        className="rail-item rail-desk"
        href="/dashboard"
        prefetch={current === "tests" ? false : undefined}
        aria-current={here("desk")}
      >
        <LayoutDashboard aria-hidden="true" />
        Your desk
      </Link>
      <Link
        className="rail-item"
        href="/"
        prefetch={current === "tests" ? false : undefined}
        aria-current={here("home")}
      >
        <House aria-hidden="true" />
        Home
      </Link>
      <Link
        className="rail-item"
        href="/sample"
        prefetch={false}
        aria-current={here("sample")}
      >
        <Timer aria-hidden="true" />
        Sample test
      </Link>
      <Link
        className="rail-item"
        href="/tests"
        prefetch={current === "tests" ? false : undefined}
        aria-current={here("tests")}
      >
        <ClipboardList aria-hidden="true" />
        Tests
      </Link>
      <AccountRailGate />
      <hr className="rail-rule" />
      <Link
        className="rail-item"
        href="/practice"
        prefetch={false}
        aria-current={here("practice")}
      >
        <Pencil aria-hidden="true" />
        Practice
      </Link>
      <Link
        className="rail-item"
        href="/guides"
        prefetch={false}
        aria-current={here("guide")}
      >
        <BookOpen aria-hidden="true" />
        Lessons
      </Link>
    </nav>
  );
}
