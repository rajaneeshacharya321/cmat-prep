// Bikram Sambat (the Nepali calendar), on top of nepali-date-converter (MIT).
// Months here are 1 (Baisakh) to 12 (Chaitra). Dates are stored in AD: BS is
// for typing and reading (D-043).
import NepaliDate from "nepali-date-converter";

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

export type BsDay = { year: number; month: number; day: number };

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
  const next =
    month === 12 ? timeOf(year + 1, 1, 1) : timeOf(year, month + 1, 1);
  return Math.round((next - timeOf(year, month, 1)) / 86400000);
}

// The AD day, as "YYYY-MM-DD".
export function bsToAd({ year, month, day }: BsDay): string {
  const date = new Date(timeOf(year, month, day));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function adToBs(time: number): BsDay {
  // Noon, so that no time zone can move it to the day before.
  const at = new Date(time);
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
