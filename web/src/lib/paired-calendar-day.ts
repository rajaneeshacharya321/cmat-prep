import { adToBs, bsMonthDays, bsToAd } from "./bs-date";
import { formatNepaliBsDay } from "./bs-date-nepali";

const firstSupportedDay = bsToAd({ year: 2000, month: 1, day: 1 });
const lastSupportedDay = bsToAd({
  year: 2090,
  month: 12,
  day: bsMonthDays(2090, 12),
});

// Study plans store calendar days, not instants. Construct a local noon so
// parsing an ISO day never shifts it across a timezone boundary.
export function pairedCalendarDay(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  if (value < firstSupportedDay || value > lastSupportedDay)
    return `${value} AD`;
  return `${formatNepaliBsDay(adToBs(date.getTime()))} BS / ${value} AD`;
}
