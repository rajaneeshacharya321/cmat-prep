"use client";

import { useEffect, useState } from "react";

import { createBrowserAuthClient } from "./browser";
import { authConfig } from "./config";

// True while someone is signed in. False with accounts off, before Supabase has
// answered, and after sign-out, so a page always starts as the guest page and
// only changes once a session is known.
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const config = authConfig();
    if (!config) return;
    const { data } = createBrowserAuthClient(config).auth.onAuthStateChange(
      (_event, session) => setSignedIn(session !== null),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return signedIn;
}
