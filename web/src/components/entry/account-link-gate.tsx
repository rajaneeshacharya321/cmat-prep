"use client";

import { useEffect, useState } from "react";
import type { MouseEvent } from "react";

import { signInHref } from "@/lib/after-sign-in";
import { whenSession } from "@/lib/supabase/session";

type LinkComponent = typeof import("./account-link").AccountLink;

// Guests keep a plain sign-in link. Only a browser with a session cookie loads
// the interactive sign-in/sign-out control and its auth dependencies.
export function AccountLinkGate({ className }: { className: string }) {
  const [AccountLink, setAccountLink] = useState<LinkComponent | null>(null);

  const signIn = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    window.location.assign(signInHref(window.location.pathname));
  };

  useEffect(
    () =>
      whenSession(() => {
        void import("./account-link")
          .then(({ AccountLink }) => setAccountLink(() => AccountLink))
          .catch(() => {});
      }),
    [],
  );

  return AccountLink ? (
    <AccountLink className={className} />
  ) : (
    <a className={className} href="/sign-in" onClick={signIn}>
      Sign in
    </a>
  );
}
