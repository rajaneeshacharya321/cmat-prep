import "server-only";

import { mockFormat, type MockFormat } from "./exam-settings";
import { mapExamSettingsRow } from "./exam-settings-row";
import { authConfig } from "./supabase/config";
import { createServerAuthClient } from "./supabase/server";

/**
 * Read the authenticated-only get_exam_settings() RPC. Guests, accounts-off
 * builds, unavailable migrations and invalid rows use the D-020 fallback.
 */
export async function readExamSettings(): Promise<MockFormat> {
  const config = authConfig();
  if (!config) return mockFormat;

  try {
    const supabase = await createServerAuthClient(config);
    const { data, error } = await supabase.rpc("get_exam_settings");
    if (error) return mockFormat;
    return mapExamSettingsRow(data) ?? mockFormat;
  } catch {
    return mockFormat;
  }
}
