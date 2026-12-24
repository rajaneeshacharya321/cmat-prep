import { describe, expect, it, vi } from "vitest";
import {
  PLAN_DONE_KEY,
  PLAN_DONE_EVENT,
  parsePlanDone,
  readPlanDoneRaw,
  setPlanDayDone,
  watchPlanDone,
} from "./study-plan-progress";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

describe("study plan completion marks", () => {
  it("keeps only real unique dates and sorts them", () => {
    expect(
      parsePlanDone(
        JSON.stringify([
          "2026-12-26",
          "2026-02-30",
          "2026-12-25",
          "2026-12-26",
          42,
        ]),
      ),
    ).toEqual(["2026-12-25", "2026-12-26"]);
    expect(parsePlanDone("not-json")).toEqual([]);
  });

  it("marks and unmarks a day idempotently in browser storage", () => {
    const storage = new MemoryStorage();
    const target = new EventTarget();
    expect(setPlanDayDone("2026-12-25", true, storage, target)).toBe(true);
    expect(setPlanDayDone("2026-12-25", true, storage, target)).toBe(true);
    expect(readPlanDoneRaw(storage)).toBe(JSON.stringify(["2026-12-25"]));
    expect(setPlanDayDone("2026-12-25", false, storage, target)).toBe(true);
    expect(readPlanDoneRaw(storage)).toBe("[]");
    expect(storage.getItem(PLAN_DONE_KEY)).toBe("[]");
  });

  it("notifies same-tab and cross-tab subscribers", () => {
    const storage = new MemoryStorage();
    const target = new EventTarget();
    const notify = vi.fn();
    const stop = watchPlanDone(notify, target);
    setPlanDayDone("2026-12-25", true, storage, target);
    target.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(2);
    stop();
    target.dispatchEvent(new Event(PLAN_DONE_EVENT));
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("rejects impossible dates and reports blocked storage", () => {
    const target = new EventTarget();
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(
      setPlanDayDone("2026-02-30", true, new MemoryStorage(), target),
    ).toBe(false);
    expect(setPlanDayDone("2026-12-25", true, broken, target)).toBe(false);
  });
});
