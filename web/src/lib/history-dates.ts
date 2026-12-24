// The dates on /history. An activity day arrives as "2026-12-24", which Date
// reads as midnight UTC: shown in the browser's own zone it would be the 23rd
// anywhere west of Greenwich. A day with no time is shown as written; a moment
// is shown in the browser's zone.
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function historyDay(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(DAY_ONLY.test(value) ? { timeZone: "UTC" } : {}),
  });
}
