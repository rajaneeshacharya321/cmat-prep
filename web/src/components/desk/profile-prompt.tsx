"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  parseStudyProfile,
  readStudyProfileRaw,
  watchStudyProfile,
} from "@/lib/study-profile";

// First time after signing in: ask once, until something has been chosen.
export function ProfilePrompt() {
  const raw = useSyncExternalStore(
    watchStudyProfile,
    readStudyProfileRaw,
    () => null,
  );
  if (raw === null || parseStudyProfile(raw).at > 0) return null;
  return (
    <p>
      <Link href="/account">Tell us which programme you are aiming for</Link>{" "}
      (optional).
    </p>
  );
}
