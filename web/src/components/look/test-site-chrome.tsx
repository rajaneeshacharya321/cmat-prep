"use client";

import { ArrowLeft, Menu, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { type RailPlace, SideRail } from "./side-rail";
import "./site-chrome.css";

// The interactive menu is only needed by the sample test. Keeping it separate
// prevents its state and event handlers from hydrating every public page.
export function TestSiteChrome({
  current,
  children,
}: {
  current: RailPlace;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <header className="tb" data-mode="test">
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
      </header>
      <SideRail current={current} mode="test" open={open} id="site-rail" />
    </>
  );
}
