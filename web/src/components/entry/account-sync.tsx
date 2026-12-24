"use client";

import { useEffect } from "react";

import { watchSheets } from "@/lib/desk";
import { watchExamDate } from "@/lib/exam-date";
import { watchMistakes } from "@/lib/mistake-notebook";
import { syncNotebook } from "@/lib/notebook-sync-client";
import { syncProfile, syncStudyProfile } from "@/lib/profile-sync-client";
import { watchStudyProfile } from "@/lib/study-profile";
import { syncSheets } from "@/lib/sheet-sync-client";
import { needsSync } from "@/lib/sync-trigger";
import { authConfig } from "@/lib/supabase/config";
import { loadBrowserAuthClient, whenSession } from "@/lib/supabase/session";

// Draws nothing. While someone is signed in it keeps their sheets and exam date
// in step with their account: once at sign-in, after every change here, and
// when the connection comes back. With accounts off, or signed out, it does
// nothing, and does not even download the Supabase library.
export function AccountSync() {
  useEffect(() => {
    const config = authConfig();
    if (!config) return;

    let userId: string | null = null;
    let running = false;
    let again = false;
    let stopped = false;
    let cleanup = () => {};

    const watch = (
      supabase: Awaited<ReturnType<typeof loadBrowserAuthClient>>,
    ) => {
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
            const id: string = userId;
            await syncSheets(supabase, id);
            // Signed in as someone else meanwhile: the next round starts over,
            // and clears this browser for them before anything is sent.
            if (userId === id) await syncProfile(supabase, id);
            if (userId === id) await syncStudyProfile(supabase, id);
            if (userId === id) await syncNotebook(supabase, id);
          } while (again && !stopped && userId);
        } finally {
          running = false;
        }
      };
      const onChange = (event?: Event) => {
        if (needsSync(event)) void run();
      };

      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        userId = session?.user.id ?? null;
        // Supabase's own advice: do not call it from inside this callback.
        setTimeout(() => void run(), 0);
      });
      const stopSheets = watchSheets(onChange);
      const stopExamDate = watchExamDate(onChange);
      const stopStudy = watchStudyProfile(onChange);
      const stopMistakes = watchMistakes(onChange);
      window.addEventListener("online", onChange);

      cleanup = () => {
        data.subscription.unsubscribe();
        stopSheets();
        stopExamDate();
        stopStudy();
        stopMistakes();
        window.removeEventListener("online", onChange);
      };
    };

    const stopWaiting = whenSession(() => {
      void loadBrowserAuthClient(config)
        .then((supabase) => {
          if (!stopped) watch(supabase);
        })
        // Offline or a failed download: the next page load tries again.
        .catch(() => {});
    });

    return () => {
      stopped = true;
      stopWaiting();
      cleanup();
    };
  }, []);

  return null;
}
