"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import {
  asMinutes,
  asProgram,
  DAILY_MINUTES,
  parseStudyProfile,
  PROGRAMS,
  readStudyProfileRaw,
  saveStudyProfile,
  type StudyProfile,
  watchStudyProfile,
} from "@/lib/study-profile";

const field = "mt-1 block w-full rounded-md border bg-background px-3 py-2";

// Outside the component: it reads the clock at the moment of the change.
function keep(profile: Omit<StudyProfile, "at">): boolean {
  return saveStudyProfile({ ...profile, at: Date.now() });
}

// The first-time profile (T-031). Both answers are optional.
export function StudyProfileForm() {
  const raw = useSyncExternalStore(
    watchStudyProfile,
    readStudyProfileRaw,
    () => null,
  );
  const [message, setMessage] = useState("");
  if (raw === null) return null;
  const profile = parseStudyProfile(raw);

  const change = (next: Partial<StudyProfile>) =>
    setMessage(
      keep({ ...profile, ...next })
        ? "Saved."
        : "This browser blocks storage, so it was not saved.",
    );

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Your study</h2>
      <p className="mt-2 text-muted-foreground">
        Both are optional. Your exam date is set on{" "}
        <Link className="underline underline-offset-4" href="/dashboard">
          your desk
        </Link>
        .
      </p>
      <label className="mt-4 block text-sm">
        Programme you are aiming for
        <select
          className={field}
          value={profile.program ?? ""}
          onChange={(e) => change({ program: asProgram(e.target.value) })}
        >
          <option value="">Not chosen</option>
          {PROGRAMS.map((program) => (
            <option key={program}>{program}</option>
          ))}
        </select>
      </label>
      <label className="mt-4 block text-sm">
        Time you can study in a day
        <select
          className={field}
          value={profile.dailyMinutes ?? ""}
          onChange={(e) =>
            change({ dailyMinutes: asMinutes(Number(e.target.value)) })
          }
        >
          <option value="">Not chosen</option>
          {DAILY_MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {`${minutes} minutes`}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-3 text-sm" role="status">
        {message}
      </p>
    </section>
  );
}
