// Study plan v1 (T-073): what to practise on each of the next days, worked out
// from the saved sheets. It is rebuilt every time, so it follows progress.
import { DAILY_GOAL, type Sheet } from "./desk";
import { dayOf, daysUntil } from "./exam-date";
import { isPractice } from "./topic-practice";

export const PLAN_DAYS = 7;
// How many of the latest sheets count: the same as the weak spots on the desk.
export const PLAN_SHEETS = 5;

export type PlanDay = {
  /** YYYY-MM-DD, local time. */
  date: string;
  category: string;
  /** Further topics when the student has more than half an hour a day. */
  extra?: string[];
  questions: number;
};

export type StudyPlan = {
  /** Days to the exam, or null when no date is set or it has passed. */
  daysLeft: number | null;
  days: PlanDay[];
};

// Untried categories first, then from the lowest share of right answers.
export function orderByNeed(
  categories: readonly string[],
  sheets: readonly Sheet[],
): string[] {
  const share = (category: string) => {
    let right = 0;
    let total = 0;
    const latest = sheets.filter((item) => item.parts).slice(0, PLAN_SHEETS);
    for (const sheet of latest) {
      for (const part of sheet.parts ?? []) {
        if (part.category !== category) continue;
        // A damaged saved record must not reorder the plan.
        if (!(part.total > 0 && part.right >= 0 && part.right <= part.total)) {
          continue;
        }
        right += part.right;
        total += part.total;
      }
    }
    return total > 0 ? right / total : -1;
  };
  return [...categories].sort((a, b) => share(a) - share(b));
}

function isoDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

// "Today", "Tomorrow", then the weekday: the plan is at most a week long.
export function planDayLabel(date: string, now: number): string {
  const day = dayOf(date);
  if (day === null) return date;
  const ahead = daysUntil(day, now);
  if (ahead === 0) return "Today";
  if (ahead === 1) return "Tomorrow";
  return WEEKDAYS[new Date(day).getDay()];
}

export function planLine(daysLeft: number | null): string {
  if (daysLeft === null) {
    return "Untried, then weakest categories first. Add your exam date and the plan stops at it.";
  }
  if (daysLeft === 0) return "Exam day. Nothing planned: good luck.";
  return `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to your exam. Untried, then weakest categories first.`;
}

// Topics of ten questions that fit a day: one up to half an hour (or when the
// student has not said), then one more for each further half hour, up to four.
export function topicsPerDay(minutes: number | null): number {
  if (minutes === null) return 1;
  return Math.min(4, Math.max(1, Math.ceil(minutes / 30)));
}

export function buildStudyPlan(input: {
  categories: readonly string[];
  sheets: readonly Sheet[];
  examDate: string | null;
  now: number;
  dailyMinutes?: number | null;
}): StudyPlan {
  const { categories, sheets, examDate, now } = input;
  const exam = dayOf(examDate);
  const until = exam === null ? null : daysUntil(exam, now);
  const daysLeft = until !== null && until >= 0 ? until : null;
  // The exam day itself gets no work.
  const length = daysLeft === null ? PLAN_DAYS : Math.min(PLAN_DAYS, daysLeft);
  // Today's topic practice waits until tomorrow: practising the topic of the
  // day must not swap it for another while the desk says the goal is done.
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const counted = sheets.filter(
    (sheet) => !(sheet.at >= midnight && isPractice(sheet)),
  );
  const order = orderByNeed(categories, counted);
  if (order.length === 0) return { daysLeft, days: [] };

  const topics = Math.min(
    topicsPerDay(input.dailyMinutes ?? null),
    order.length,
  );
  const today = new Date(now);
  const days = Array.from({ length }, (_, index) => {
    const [category, ...extra] = Array.from(
      { length: topics },
      (_, k) => order[(index * topics + k) % order.length],
    );
    return {
      date: isoDay(
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + index,
        ),
      ),
      category,
      ...(extra.length > 0 && { extra }),
      questions: DAILY_GOAL * topics,
    };
  });
  return { daysLeft, days };
}
