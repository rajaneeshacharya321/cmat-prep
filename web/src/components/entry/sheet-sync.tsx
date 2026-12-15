"use client";

import { useEffect } from "react";

import { watchSheets } from "@/lib/desk";
import { createBrowserAuthClient } from "@/lib/supabase/browser";
import { authConfig } from "@/lib/supabase/config";
import { syncSheets } from "@/lib/sheet-sync-client";

// Draws nothing. While someone is signed in it keeps their sheets in step with
// their account: once at sign-in, after every sheet they hand in, and when the
// connection comes back. With accounts off, or signed out, it does nothing.
export function SheetSync() {
  useEffect(() => {
    const config = authConfig();
    if (!config) return;
    const supabase = createBrowserAuthClient(config);

    let userId: string | null = null;
    let running = false;
    let again = false;
    let stopped = false;

    const run = async () => {
      if (!userId) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await syncSheets(supabase, userId);
        } while (again && !stopped && userId);
      } finally {
        running = false;
      }
    };
    const onChange = () => void run();

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      userId = session?.user.id ?? null;
      // Supabase's own advice: do not call it from inside this callback.
      setTimeout(() => void run(), 0);
    });
    const stopWatching = watchSheets(onChange);
    window.addEventListener("online", onChange);

    return () => {
      stopped = true;
      data.subscription.unsubscribe();
      stopWatching();
      window.removeEventListener("online", onChange);
    };
  }, []);

  return null;
}
