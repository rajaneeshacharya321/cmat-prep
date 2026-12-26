// PostgREST and PostgreSQL use stable codes when a referenced function,
// table, or column is missing. These are deployment/setup gaps, not faults
// the signed-in student can fix or retry.
const MISSING_SCHEMA_CODES = new Set([
  "PGRST202", // Function missing from the PostgREST schema cache.
  "PGRST204", // Column missing from the PostgREST schema cache.
  "PGRST205", // Table missing from the PostgREST schema cache.
  "42883", // PostgreSQL undefined_function.
  "42P01", // PostgreSQL undefined_table.
  "42703", // PostgreSQL undefined_column.
]);

type Caller = {
  rpc?: (...args: never[]) => PromiseLike<unknown>;
};

// Watches the client's RPC calls and says afterwards whether one referenced
// a missing schema object. Every server call awaits rpc() directly (no
// chaining), which is what makes replacing it safe.
export function watchMissingFunctions(
  client: object,
  onError?: (name: string, error: { code?: string }) => void,
): () => boolean {
  const target = client as Caller;
  let missing = false;
  const rpc = target.rpc?.bind(client);
  if (rpc) {
    target.rpc = async (...args: never[]) => {
      const result = await rpc(...args);
      const error = (result as { error?: { code?: string } | null }).error;
      if (error?.code && MISSING_SCHEMA_CODES.has(error.code)) missing = true;
      if (error) onError?.(String(args[0]), error);
      return result;
    };
  }
  return () => missing;
}
