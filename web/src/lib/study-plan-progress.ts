import { dayOf } from "./exam-date";

export const PLAN_DONE_KEY = "cmat-plan-done-v1";
export const PLAN_DONE_EVENT = "cmat:plan-done";

type PlanStorage = Pick<Storage, "getItem" | "setItem">;

export function parsePlanDone(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return Array.from(
      new Set(
        value.filter(
          (date): date is string =>
            typeof date === "string" && dayOf(date) !== null,
        ),
      ),
    ).sort();
  } catch {
    return [];
  }
}

export function readPlanDoneRaw(storage: PlanStorage = localStorage): string {
  try {
    return storage.getItem(PLAN_DONE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function writePlanDone(
  dates: readonly string[],
  storage: PlanStorage = localStorage,
): boolean {
  const clean = parsePlanDone(JSON.stringify(dates));
  try {
    storage.setItem(PLAN_DONE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function setPlanDayDone(
  date: string,
  done: boolean,
  storage: PlanStorage = localStorage,
  events: EventTarget = window,
): boolean {
  if (dayOf(date) === null) return false;
  const dates = new Set(parsePlanDone(readPlanDoneRaw(storage)));
  if (done) dates.add(date);
  else dates.delete(date);
  const saved = writePlanDone(Array.from(dates), storage);
  if (saved) events.dispatchEvent(new Event(PLAN_DONE_EVENT));
  return saved;
}

export function watchPlanDone(
  notify: () => void,
  target: EventTarget = window,
): () => void {
  target.addEventListener(PLAN_DONE_EVENT, notify);
  target.addEventListener("storage", notify);
  return () => {
    target.removeEventListener(PLAN_DONE_EVENT, notify);
    target.removeEventListener("storage", notify);
  };
}
