"use client";

import { useEffect, useState } from "react";

import { historyDay } from "@/lib/history-dates";
import {
  fetchMyReports,
  KIND_TEXT,
  STATUS_TEXT,
  type MyReport,
} from "@/lib/my-reports";

// Shows nothing until the student has reported something. Signed out or offline
// also shows nothing: the history list on the same page already says so.
export function MyReports() {
  const [items, setItems] = useState<MyReport[]>([]);

  useEffect(() => {
    let live = true;
    fetchMyReports().then((list) => {
      if (live && list) setItems(list);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!items.length) return null;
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
