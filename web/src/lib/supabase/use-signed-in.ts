"use client";

import { useEffect, useState } from "react";

import { authConfig } from "./config";
import { loadBrowserAuthClient, whenSession } from "./session";

// True while someone is signed in. False with accounts off, before Supabase has
// answered, and after sign-out, so a page always starts as the guest page and
// only changes once a session is known.
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const config = authConfig();
    if (!config) return;
    let stopped = false;
    let unsubscribe = () => {};
    const stopWaiting = whenSession(() => {
      void loadBrowserAuthClient(config)
        .then((supabase) => {
          if (stopped) return;
          const { data } = supabase.auth.onAuthStateChange((_event, session) =>
            setSignedIn(session !== null),
          );
          unsubscribe = () => data.subscription.unsubscribe();
        })
        // Offline or a failed download: the page stays the guest page.
        .catch(() => {});
    });
    return () => {
      stopped = true;
      stopWaiting();
      unsubscribe();
    };
  }, []);

  return signedIn;
}
