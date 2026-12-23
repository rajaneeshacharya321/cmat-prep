"use client";

import { type CSSProperties, useState, useSyncExternalStore } from "react";
import {
  adToBs,
  BS_MONTHS,
  bsMonthDays,
  bsToAd,
  formatBs,
  type BsDay,
} from "@/lib/bs-date";
import {
  type Calendar,
  countdown,
  dayOf,
  daysUntil,
  EXAM_DATE_MAX,
  EXAM_DATE_MIN,
  readCalendar,
  readExamDate,
  saveCalendar,
  saveExamDate,
  usableExamDate,
  watchExamDate,
} from "@/lib/exam-date";

const inAd = (day: number) =>
  new Date(day).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const numbers = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

// The desk's one sticky note (D-041): your own exam date and the days left.
// It takes the date in BS or AD, stores AD and shows both (D-043).
export function DateNote({ now }: { now: number }) {
  const date = useSyncExternalStore(watchExamDate, readExamDate, () => null);
  const [editing, setEditing] = useState(false);
  // The calendar used last, until the student presses the other button.
  const saved = useSyncExternalStore<Calendar>(
    watchExamDate,
    readCalendar,
    () => "bs",
  );
  const [chosen, setCalendar] = useState<Calendar | null>(null);
  const calendar = chosen ?? saved;
  const [picked, setPicked] = useState<BsDay | null>(null);
  const day = dayOf(date);

  // The BS boxes start at the saved date, else today.
  const today = adToBs(now);
  const bs = picked ?? (day === null ? today : adToBs(day));
  const years = numbers(
    Math.min(today.year, bs.year),
    Math.max(today.year + 2, bs.year),
  );
  const choose = (change: Partial<BsDay>) => {
    const next = { ...bs, ...change };
    const last = bsMonthDays(next.year, next.month);
    setPicked({ ...next, day: Math.min(next.day, last) });
  };

  return (
    <aside
      className="desk-note"
      aria-label="Your exam date"
      style={{ "--i": 4 } as CSSProperties}
    >
      {day !== null && !editing ? (
        <>
          <p className="desk-note-big">{countdown(daysUntil(day, now))}</p>
          <p>{`Your exam date: ${formatBs(day)} BS (${inAd(day)})`}</p>
          <button
            type="button"
            onClick={() => {
              setCalendar(null);
              setPicked(null);
              setEditing(true);
            }}
          >
            Change
          </button>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value =
              calendar === "bs"
                ? bsToAd(bs)
                : new FormData(event.currentTarget).get("date");
            if (typeof value !== "string" || !usableExamDate(value)) return;
            saveCalendar(calendar);
            saveExamDate(value);
            setEditing(false);
          }}
        >
          <p className="desk-note-big">Exam date</p>
          <p>Add yours and the desk counts down.</p>
          <p className="desk-note-row" role="group" aria-label="Calendar">
            {(["bs", "ad"] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={calendar === name}
                onClick={() => setCalendar(name)}
              >
                {name.toUpperCase()}
              </button>
            ))}
          </p>
          {calendar === "bs" ? (
            <>
              <div className="desk-note-bs">
                <select
                  aria-label="Day (BS)"
                  value={bs.day}
                  onChange={(event) =>
                    choose({ day: Number(event.target.value) })
                  }
                >
                  {numbers(1, bsMonthDays(bs.year, bs.month)).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Month (BS)"
                  value={bs.month}
                  onChange={(event) =>
                    choose({ month: Number(event.target.value) })
                  }
                >
                  {BS_MONTHS.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year (BS)"
                  value={bs.year}
                  onChange={(event) =>
                    choose({ year: Number(event.target.value) })
                  }
                >
                  {years.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <p>{`That is ${inAd(dayOf(bsToAd(bs)) ?? now)} in AD.`}</p>
            </>
          ) : (
            <input
              type="date"
              name="date"
              aria-label="Exam date (AD)"
              min={EXAM_DATE_MIN}
              max={EXAM_DATE_MAX}
              defaultValue={date ?? ""}
              required
            />
          )}
          <p className="desk-note-row">
            <button type="submit">Save</button>
            {date && (
              <button
                type="button"
                onClick={() => {
                  saveExamDate(null);
                  setPicked(null);
                  setEditing(false);
                }}
              >
                Remove
              </button>
            )}
          </p>
        </form>
      )}
    </aside>
  );
}
