// Keeps the mistake notebook in step with the account (t239).
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  MISTAKES_DONE_KEY,
  MISTAKES_EVENT,
  MISTAKES_KEY,
} from "./mistake-notebook";
import { mergeBooks, sameBook, toBook } from "./notebook-sync";

function readLocal() {
  try {
    return toBook({
      entries: JSON.parse(localStorage.getItem(MISTAKES_KEY) ?? "[]"),
      done: JSON.parse(localStorage.getItem(MISTAKES_DONE_KEY) ?? "{}"),
    });
  } catch {
    return toBook(null);
  }
}

// A failure (offline, or the database lacks the table) leaves this browser's
// notebook as it was; the next sync tries again.
export async function syncNotebook(
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("mistake_notebooks")
    .select("book")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return;
  const remote = toBook(data?.book);
  // Read after the request, so an answer given meanwhile is included.
  const local = readLocal();
  const merged = mergeBooks(local, remote);

  if (!sameBook(merged, local)) {
    try {
      localStorage.setItem(MISTAKES_DONE_KEY, JSON.stringify(merged.done));
      localStorage.setItem(MISTAKES_KEY, JSON.stringify(merged.entries));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(MISTAKES_EVENT));
  }
  if (!sameBook(merged, remote)) {
    await supabase.from("mistake_notebooks").upsert(
      {
        user_id: userId,
        book: merged,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  }
}
