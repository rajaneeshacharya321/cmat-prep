"use client";

import { useEffect, useState } from "react";

import { historyDay } from "@/lib/history-dates";
import {
  KIND_TEXT,
  loadMyReports,
  MY_REPORTS_NOT_SET_UP,
  STATUS_TEXT,
  type MyReportsState,
} from "@/lib/my-reports";

// Shows nothing until the student has reported something. Signed out or offline
// also shows nothing: the history list on the same page already says so. One
// plain line when the database is not set up for the list yet (T-590), so an
// empty space is not read as "nothing was recorded".
export function MyReports() {
  const [state, setState] = useState<MyReportsState>({ kind: "none" });

  useEffect(() => {
    let live = true;
    loadMyReports().then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, []);

  if (state.kind === "not_set_up") {
    return <p role="status">{MY_REPORTS_NOT_SET_UP}</p>;
  }
  if (state.kind !== "items" || !state.items.length) return null;
  const items = state.items;
  return (
    <details>
      <summary>Questions you reported ({items.length})</summary>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <p>
              {KIND_TEXT[item.kind]} · {historyDay(item.createdAt)} ·{" "}
              <strong>{STATUS_TEXT[item.status]}</strong>
            </p>
            {item.stem ? <p>{item.stem}</p> : null}
            {item.note ? <p>Your note: {item.note}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
