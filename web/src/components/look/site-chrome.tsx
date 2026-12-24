"use client";

import { ArrowLeft, Menu, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { AccountLink } from "@/components/entry/account-link";

import { Logo } from "./logo";
import { type RailPlace, SideRail } from "./side-rail";
import "./site-chrome.css";

const PAGES: { href: string; name: string; place: RailPlace }[] = [
  { href: "/dashboard", name: "Your desk", place: "desk" },
  { href: "/", name: "Home", place: "home" },
  { href: "/sample", name: "Sample test", place: "sample" },
  { href: "/tests", name: "Tests", place: "tests" },
];

// The top bar and the side rail of every page but the home page, which has its
// own copy of both (D-047, D-049). In test mode the bar is nearly empty: a Menu
// button and, while the rail is shut, Exit test. The rail starts shut and holds
// Exit test when it is open.
export function SiteChrome({
  current,
  test = false,
  children,
}: {
  current: RailPlace;
  test?: boolean;
  // test mode only: the test's own tools (view, settings, sound, clock)
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!test || !open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [test, open]);

  return (
    <>
      <header className="tb" data-mode={test ? "test" : "page"}>
        {test ? (
          <>
            <button
              type="button"
              className="tb-menu"
              aria-expanded={open}
              aria-controls="site-rail"
              onClick={() => setOpen(!open)}
            >
              {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              Menu
            </button>
            {open ? null : (
              <Link className="tb-exit" href="/">
                <ArrowLeft aria-hidden="true" />
                Exit test
              </Link>
            )}
            <div className="tb-tools ex-bar">{children}</div>
          </>
        ) : (
          <>
            <Logo />
            <nav className="tb-links" aria-label="Pages">
              {PAGES.map(({ href, name, place }) => (
                <Link
                  key={place}
                  className={place === "desk" ? "tb-link tb-desk" : "tb-link"}
                  href={href}
                  aria-current={current === place ? "page" : undefined}
                >
                  {name}
                </Link>
              ))}
            </nav>
            {current === "sign-in" ? null : (
              <AccountLink className="tb-signin" />
            )}
          </>
        )}
      </header>
      <SideRail
        id="site-rail"
        current={current}
        mode={test ? "test" : "page"}
        open={test ? open : true}
      />
    </>
  );
}
