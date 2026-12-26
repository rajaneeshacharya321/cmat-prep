import { adToBs, bsToAd, type BsDay } from "./bs-date";

// Common Nepali names, in calendar order.
export const NEPALI_BS_MONTHS = [
  "वैशाख",
  "जेठ",
  "असार",
  "साउन",
  "भदौ",
  "असोज",
  "कात्तिक",
  "मंसिर",
  "पुस",
  "माघ",
  "फागुन",
  "चैत",
] as const;

function devanagariDigits(value: number): string {
  return String(value).replace(
    /[0-9]/g,
    (digit) => "०१२३४५६७८९"[Number(digit)],
  );
}

// Validate through the shared calendar table before formatting a BS day.
export function formatNepaliBsDay(date: BsDay): string {
  bsToAd(date);
  return `${devanagariDigits(date.day)} ${NEPALI_BS_MONTHS[date.month - 1]} ${devanagariDigits(date.year)}`;
}

// Uses the same local-calendar-day convention as adToBs.
export function formatNepaliBs(time: number): string {
  return formatNepaliBsDay(adToBs(time));
}
