// Everything named NEXT_PUBLIC_ is written into the script every visitor
// downloads. A Supabase secret or service_role key there would let anyone read
// and change every row, past row level security.
export function isSecretKey(key: string): boolean {
  const value = key.trim();
  if (value.startsWith("sb_secret_")) return true;
  const payload = value.split(".")[1]; // the older keys are JWTs
  if (!payload) return false;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json)?.role === "service_role";
  } catch {
    return false;
  }
}
