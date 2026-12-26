"use client";

import { useEffect, useState } from "react";

import { whenSession } from "@/lib/supabase/session";

type SyncComponent = typeof import("./account-sync").AccountSync;

// Keep the account synchronizer out of guest initial JS. A session cookie is
// the only signal needed to download the sync code; AccountSync still owns the
// actual auth listener and synchronization lifecycle.
export function AccountSyncGate() {
  const [Sync, setSync] = useState<SyncComponent | null>(null);

  useEffect(
    () =>
      whenSession(() => {
        void import("./account-sync")
          .then(({ AccountSync }) => setSync(() => AccountSync))
          .catch(() => {});
      }),
    [],
  );

  return Sync ? <Sync /> : null;
}
