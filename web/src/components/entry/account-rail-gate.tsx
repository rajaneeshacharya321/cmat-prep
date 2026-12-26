"use client";

import { useEffect, useState } from "react";

import { whenSession } from "@/lib/supabase/session";

type RailComponent = typeof import("./account-rail-item").AccountRailItem;

// The account rail item is absent for guests and is loaded only after a session
// cookie appears, so it does not pull auth code into public initial JS.
export function AccountRailGate() {
  const [AccountRailItem, setAccountRailItem] = useState<RailComponent | null>(
    null,
  );

  useEffect(
    () =>
      whenSession(() => {
        void import("./account-rail-item")
          .then(({ AccountRailItem }) =>
            setAccountRailItem(() => AccountRailItem),
          )
          .catch(() => {});
      }),
    [],
  );

  return AccountRailItem ? <AccountRailItem /> : null;
}
