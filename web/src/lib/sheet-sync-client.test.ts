import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseSheets, readSheetsRaw, writeSheets, type Sheet } from "./desk";
import { sheetToRow } from "./sheet-sync";
import { syncSheets } from "./sheet-sync-client";
import { stubBlockedStorage, stubBrowser } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

const sheet = (at: number, extra: Partial<Sheet> = {}): Sheet => ({
  at,
  score: 1,
  total: 2,
  weakest: null,
  ...extra,
});

// Answers the one read and records the one write syncSheets makes.
function account(data: unknown[] | null, error: unknown = null) {
  const upsert = vi.fn(async () => ({ error: null }));
  const from = () => ({
    select: () => ({
      order: () => ({ limit: async () => ({ data, error }) }),
    }),
    upsert,
  });
  return { client: { from } as unknown as SupabaseClient, upsert };
}

const stored = () => parseSheets(readSheetsRaw()).map((s) => s.at);

describe("syncSheets", () => {
  it("pulls the account's sheets and sends only the ones it lacks", async () => {
    stubBrowser();
    writeSheets([sheet(30), sheet(10)]);
    const { client, upsert } = account([
      sheetToRow(sheet(20), "u"),
      sheetToRow(sheet(10), "u"),
    ]);

    await syncSheets(client, "u");

    expect(stored()).toEqual([30, 20, 10]);
    expect(upsert).toHaveBeenCalledWith([sheetToRow(sheet(30), "u")], {
      onConflict: "user_id,at_ms",
      ignoreDuplicates: true,
    });
  });

  it("changes nothing when the read fails", async () => {
    stubBrowser();
    writeSheets([sheet(30)]);
    const { client, upsert } = account(null, { message: "offline" });

    await syncSheets(client, "u");

    expect(stored()).toEqual([30]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("keeps a sheet the server would refuse and does not send it", async () => {
    stubBrowser();
    writeSheets([sheet(30, { score: 3, total: 2 })]);
    const { client, upsert } = account([]);

    await syncSheets(client, "u");

    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not throw when the browser blocks storage", async () => {
    stubBlockedStorage();
    const { client, upsert } = account([sheetToRow(sheet(20), "u")]);

    await expect(syncSheets(client, "u")).resolves.toBeUndefined();
    expect(upsert).not.toHaveBeenCalled();
  });
});
