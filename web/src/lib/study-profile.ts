// The programme a student aims for and the minutes a day they mean to study
// (T-031). Kept in this browser; a signed-in student's copy follows the account
// (profile-sync-client.ts). The exam date is apart, in exam-date.ts.

// The programmes admitting through CMAT in 2026 (docs/EXAM-FACTS.md). The
// database accepts the same list (20261224000500_study_profile.sql).
export const PROGRAMS = [
  "BBA",
  "BBM",
  "BITM",
  "BPA",
  "BHM",
  "BTTM",
  "BBA-F",
  "BMS",
] as const;
export type Program = (typeof PROGRAMS)[number];

export const DAILY_MINUTES = [15, 30, 45, 60, 90, 120] as const;

export type StudyProfile = {
  program: Program | null;
  dailyMinutes: number | null;
  /** When it was last changed, in milliseconds; 0 when never. */
  at: number;
};

export const STUDY_PROFILE_KEY = "cmat-study-profile";
export const STUDY_PROFILE_EVENT = "cmat:study-profile";

export const NO_PROFILE: StudyProfile = {
  program: null,
  dailyMinutes: null,
  at: 0,
};

export function asProgram(value: unknown): Program | null {
  return PROGRAMS.find((program) => program === value) ?? null;
}

export function asMinutes(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 10 &&
    value <= 600
    ? value
    : null;
}

export function asStamp(value: unknown): number {
  return Number.isSafeInteger(value) && (value as number) > 0
    ? (value as number)
    : 0;
}

export function parseStudyProfile(raw: string | null): StudyProfile {
  try {
    const data = JSON.parse(raw ?? "null") as Partial<StudyProfile> | null;
    return {
      program: asProgram(data?.program),
      dailyMinutes: asMinutes(data?.dailyMinutes),
      at: asStamp(data?.at),
    };
  } catch {
    return NO_PROFILE;
  }
}

export function readStudyProfileRaw(): string {
  try {
    return localStorage.getItem(STUDY_PROFILE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function watchStudyProfile(onChange: () => void): () => void {
  window.addEventListener(STUDY_PROFILE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STUDY_PROFILE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// False when the browser refuses storage.
export function saveStudyProfile(profile: StudyProfile): boolean {
  try {
    localStorage.setItem(STUDY_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(STUDY_PROFILE_EVENT));
  return true;
}
