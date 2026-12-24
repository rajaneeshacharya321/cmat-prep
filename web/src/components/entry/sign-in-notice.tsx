"use client";

import { useSearchParams } from "next/navigation";

// The callback sends people back with ?error=callback when a sign-in fails.
export function SignInNotice() {
  const params = useSearchParams();
  if (params.get("closed") === "1") {
    return (
      <p className="entry-status" role="status">
        Your account is closed and its data is deleted.
      </p>
    );
  }
  if (params.get("error") !== "callback") return null;
  return (
    <p className="entry-status" role="alert">
      That sign-in did not finish. An email link only works in the browser that
      asked for it, and only once. Please try again here.
    </p>
  );
}
