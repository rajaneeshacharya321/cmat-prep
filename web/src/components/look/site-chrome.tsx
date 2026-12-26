import Link from "next/link";

import { AccountLinkGate } from "@/components/entry/account-link-gate";

import { Logo } from "./logo";
import { type RailPlace, SideRail } from "./side-rail";
import "./site-chrome.css";

const PAGES: { href: string; name: string; place: RailPlace }[] = [
  { href: "/dashboard", name: "Your desk", place: "desk" },
  { href: "/", name: "Home", place: "home" },
  { href: "/sample", name: "Sample test", place: "sample" },
  { href: "/tests", name: "Tests", place: "tests" },
];

// Static page navigation. Keep the account controls as small client leaves so
// ordinary public pages do not hydrate the test-menu state machine.
export function SiteChrome({ current }: { current: RailPlace }) {
  return (
    <>
      <header className="tb" data-mode="page">
        <Logo prefetch={current === "tests" ? false : undefined} />
        <nav className="tb-links" aria-label="Pages">
          {PAGES.map(({ href, name, place }) => (
            <Link
              key={place}
              className={place === "desk" ? "tb-link tb-desk" : "tb-link"}
              href={href}
              prefetch={
                current === "tests" || href === "/sample" ? false : undefined
              }
              aria-current={current === place ? "page" : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
        {current === "sign-in" ? null : (
          <AccountLinkGate className="tb-signin" />
        )}
      </header>
      <SideRail current={current} mode="page" open />
    </>
  );
}
