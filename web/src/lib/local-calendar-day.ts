import { pairedCalendarDay } from "./paired-calendar-day";

// A browser-local day can differ from the UTC day of the same instant.
export function localCalendarDay(date: Date): string | null {
  if (!Number.isFinite(date.getTime())) return null;
  const year = date.getFullYear();
  if (year < 0 || year > 9999) return null;
  const two = (value: number) => String(value).padStart(2, "0");
  return pairedCalendarDay(
    `${String(year).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`,
  );
}
