"use client";

import { useSearchParams } from "next/navigation";

// The callback sends people back with ?error=callback when a sign-in fails.
export function SignInNotice() {
  const failed = useSearchParams().get("error") === "callback";
  if (!failed) return null;
  return (
    <p className="entry-status" role="alert">
      That sign-in did not finish. An email link only works in the browser that
      asked for it, and only once. Please try again here.
    </p>
  );
}
