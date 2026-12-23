// Moving sheets between this browser and the account (T-131). Only the pure
// parts live here: turning a sheet into a row and back, and merging two lists.
// The calls to Supabase are in sheet-sync-client.ts.

import { parseSheets, SHEET_KEEP, type Sheet } from "./desk";

// A row of the `sheets` table (supabase/migrations).
export type SheetRow = {
  user_id: string;
  at_ms: number;
  score: number;
  total: number;
  weakest: string | null;
  answered: number | null;
  parts: unknown;
  name: string | null;
};

export function sheetToRow(sheet: Sheet, userId: string): SheetRow {
  return {
    user_id: userId,
    at_ms: sheet.at,
    score: sheet.score,
    total: sheet.total,
    weakest: sheet.weakest,
    answered: sheet.answered ?? null,
    parts: sheet.parts ?? null,
    name: sheet.name ?? null,
  };
}

// A row that is not a sheet is left out, as a broken record is on the desk.
export function rowToSheet(row: unknown): Sheet | null {
  if (typeof row !== "object" || row === null) return null;
  const { at_ms, score, total, weakest, answered, parts, name } = row as Record<
    string,
    unknown
  >;
  const record: Record<string, unknown> = {
    at: typeof at_ms === "string" ? Number(at_ms) : at_ms,
    score,
    total,
    weakest,
  };
  if (answered !== null && answered !== undefined) record.answered = answered;
  if (parts !== null && parts !== undefined) record.parts = parts;
  if (name !== null && name !== undefined) record.name = name;
  return parseSheets(JSON.stringify([record]))[0] ?? null;
}

export function rowsToSheets(rows: readonly unknown[]): Sheet[] {
  return rows.map(rowToSheet).filter((sheet): sheet is Sheet => sheet !== null);
}

// Both lists together, newest first. A sheet in both is one sheet (same moment),
// and this browser's copy wins.
export function mergeSheets(
  local: readonly Sheet[],
  remote: readonly Sheet[],
): Sheet[] {
  const byMoment = new Map<number, Sheet>();
  for (const sheet of remote) byMoment.set(sheet.at, sheet);
  for (const sheet of local) byMoment.set(sheet.at, sheet);
  return Array.from(byMoment.values())
    .sort((a, b) => b.at - a.at)
    .slice(0, SHEET_KEEP);
}

// The sheets the account does not have yet.
export function missingFrom(
  local: readonly Sheet[],
  remote: readonly Sheet[],
): Sheet[] {
  const have = new Set(remote.map((sheet) => sheet.at));
  return local.filter((sheet) => !have.has(sheet.at));
}

// What the server accepts (supabase/migrations/20261220000100_input_limits.sql).
// One sheet the server refuses would refuse the whole batch it travels in, and
// then every later sync, so a sheet outside these limits (a hand-edited browser
// store) is kept here and never sent. The parts limit is the server's 8000
// bytes of jsonb text with room for the spaces jsonb adds; maxPartsJson counts
// UTF-8 bytes, since a Devanagari letter takes three.
export const SHEET_SERVER_LIMITS = {
  maxTotal: 1000,
  maxText: 120,
  maxParts: 50,
  maxPartsJson: 6000,
  maxAtMs: 4102444800000,
} as const;

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

// Postgres stores no NUL character, in text or in jsonb.
function storable(value: string): boolean {
  return !value.includes("\u0000");
}

function fitsText(value: string | undefined | null): boolean {
  if (value == null) return true;
  return [...value].length <= SHEET_SERVER_LIMITS.maxText && storable(value);
}

export function fitsServerLimits(sheet: Sheet): boolean {
  const { maxTotal, maxParts, maxPartsJson, maxAtMs } = SHEET_SERVER_LIMITS;
  if (!isCount(sheet.at) || sheet.at > maxAtMs) return false;
  if (!isCount(sheet.score) || !isCount(sheet.total)) return false;
  if (sheet.total > maxTotal || sheet.score > sheet.total) return false;
  if (sheet.answered !== undefined) {
    if (!isCount(sheet.answered) || sheet.answered > sheet.total) return false;
  }
  if (!fitsText(sheet.name) || !fitsText(sheet.weakest)) return false;
  if (sheet.parts !== undefined) {
    if (sheet.parts.length > maxParts) return false;
    if (!sheet.parts.every((part) => storable(part.category))) return false;
    const json = JSON.stringify(sheet.parts);
    if (new TextEncoder().encode(json).length > maxPartsJson) return false;
  }
  return true;
}

// True when the merged list is not what this browser already holds.
export function differs(a: readonly Sheet[], b: readonly Sheet[]): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}
