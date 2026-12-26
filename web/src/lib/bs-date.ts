// Bikram Sambat (the Nepali calendar), on top of nepali-date-converter (MIT).
// Months here are 1 (Baisakh) to 12 (Chaitra). Dates are stored in AD: BS is
// for typing and reading (D-043).
import NepaliDate, { dateConfigMap } from "nepali-date-converter";

export const BS_MONTHS = [
  "Baisakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

// Names used by nepali-date-converter's dateConfigMap. Its "Asar" and
// "Aswin" keys differ from the site labels above ("Ashadh" and "Ashwin").
const CALENDAR_MONTH_KEYS = [
  "Baisakh",
  "Jestha",
  "Asar",
  "Shrawan",
  "Bhadra",
  "Aswin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
] as const;

export type BsDay = { year: number; month: number; day: number };

function assertBsYearMonth(year: number, month: number): void {
  if (!Number.isInteger(year)) {
    throw new RangeError("BS year must be an integer.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("BS month must be an integer from 1 to 12.");
  }
}

// Local midnight of a BS day.
function timeOf(year: number, month: number, day: number): number {
  const date = new NepaliDate(year, month - 1, day).toJsDate();
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

export function bsMonthDays(year: number, month: number): number {
  assertBsYearMonth(year, month);

  // Validate against the converter's supported range, then read the same
  // calendar table it uses. Computing the next month would reject Chaitra
  // 2090 because Baisakh 2091 is outside the converter's supported range.
  timeOf(year, month, 1);
  const calendar = dateConfigMap[String(year)];
  const monthKey = CALENDAR_MONTH_KEYS[month - 1];
  const days = calendar?.[monthKey];
  if (typeof days !== "number") {
    throw new RangeError(`BS calendar data is unavailable for ${year}.`);
  }
  return days;
}

// The AD day, as "YYYY-MM-DD".
export function bsToAd({ year, month, day }: BsDay): string {
  if (!Number.isInteger(day)) {
    throw new RangeError("BS day must be an integer.");
  }
  const daysInMonth = bsMonthDays(year, month);
  if (day < 1 || day > daysInMonth) {
    throw new RangeError(
      `BS day must be between 1 and ${daysInMonth} for ${year}-${month}.`,
    );
  }
  const date = new Date(timeOf(year, month, day));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function adToBs(time: number): BsDay {
  const timestamp = new Date(time);
  if (!Number.isFinite(time) || Number.isNaN(timestamp.getTime())) {
    throw new RangeError("AD timestamp must be a finite, valid date.");
  }
  // Noon, so that no time zone can move it to the day before.
  const at = timestamp;
  const date = new NepaliDate(
    new Date(at.getFullYear(), at.getMonth(), at.getDate(), 12),
  );
  return {
    year: date.getYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

export function formatBs(time: number): string {
  const { year, month, day } = adToBs(time);
  return `${day} ${BS_MONTHS[month - 1]} ${year}`;
}
