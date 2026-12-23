// Calls to Supabase that keep this browser's sheets and the account's in step
// (T-131). The pure parts are in sheet-sync.ts.

import type { SupabaseClient } from "@supabase/supabase-js";

import { claimBrowserData } from "./browser-owner";
import { parseSheets, readSheetsRaw, SHEET_KEEP, writeSheets } from "./desk";
import {
  differs,
  fitsServerLimits,
  mergeSheets,
  missingFrom,
  rowsToSheets,
  sheetToRow,
} from "./sheet-sync";

// Pulls the account's sheets into this browser, then sends the account the
// ones it does not have. Any failure leaves things as they were: the browser's
// own sheets are never lost, and the next sync tries again.
export async function syncSheets(
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  // First, so another student's work is gone before anything is read to send.
  claimBrowserData(userId);
  const { data, error } = await supabase
    .from("sheets")
    .select("*")
    .order("at_ms", { ascending: false })
    .limit(SHEET_KEEP);
  if (error) return;

  const remote = rowsToSheets(data ?? []);
  const local = parseSheets(readSheetsRaw());
  const merged = mergeSheets(local, remote);
  if (differs(merged, local)) writeSheets(merged);

  const toSend = missingFrom(merged, remote).filter(fitsServerLimits);
  if (toSend.length === 0) return;
  await supabase.from("sheets").upsert(
    toSend.map((sheet) => sheetToRow(sheet, userId)),
    { onConflict: "user_id,at_ms", ignoreDuplicates: true },
  );
}
