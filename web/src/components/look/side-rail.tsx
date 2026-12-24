import {
  BookOpen,
  ClipboardList,
  House,
  LayoutDashboard,
  LogOut,
  Pencil,
  Timer,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { AccountRailItem } from "@/components/entry/account-rail-item";

import "./side-rail.css";
import "./top-bar.css";

export type RailPlace =
  "home" | "sample" | "desk" | "sign-in" | "guide" | "tests";

const later: { name: string; Icon: LucideIcon }[] = [
  { name: "Practice", Icon: Pencil },
  { name: "Lessons", Icon: BookOpen },
];

// The side half of the L-shaped nav (D-047); the top bar is the other half.
// Plain on purpose: a solid dark rail under the bar, fixed to the left edge, so
// a page keeps its own centre and the scan camera still sees a centred sheet.
// onSoon is what the page does when a page that does not exist yet is pressed.
export function SideRail({
  current,
  onSoon,
  mode,
  open = true,
  id,
}: {
  current: RailPlace;
  onSoon?: () => void;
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
        <Link className="rail-item rail-exit" href="/">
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
        aria-current={here("desk")}
      >
        <LayoutDashboard aria-hidden="true" />
        Your desk
      </Link>
      <Link className="rail-item" href="/" aria-current={here("home")}>
        <House aria-hidden="true" />
        Home
      </Link>
      <Link className="rail-item" href="/sample" aria-current={here("sample")}>
        <Timer aria-hidden="true" />
        Sample test
      </Link>
      <Link className="rail-item" href="/tests" aria-current={here("tests")}>
        <ClipboardList aria-hidden="true" />
        Tests
      </Link>
      <AccountRailItem />
      <hr className="rail-rule" />
      {later.map(({ name, Icon }) => {
        const body = (
          <>
            <Icon aria-hidden="true" />
            {name}
            <small>Soon</small>
          </>
        );
        return onSoon ? (
          <button
            type="button"
            className="rail-item later"
            key={name}
            onClick={onSoon}
          >
            {body}
          </button>
        ) : (
          <span className="rail-item later" key={name} aria-disabled="true">
            {body}
          </span>
        );
      })}
    </nav>
  );
}
