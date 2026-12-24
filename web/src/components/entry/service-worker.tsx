"use client";

import { useEffect } from "react";

// Turns on the offline shell (public/sw.js). Not in development: a worker that
// keeps files would serve old code while it is being changed.
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker
      ?.register("/sw.js", { updateViaCache: "none" })
      .catch(() => {
        // the site works without it
      });
  }, []);
  return null;
}
