// A database that has not had a migration run yet answers a function call with
// PGRST202. That is a setup step left for the owner, not a fault of the student
// or a passing error, so the routes name it.

type Caller = {
  rpc?: (...args: never[]) => PromiseLike<unknown>;
};

// Watches the client's function calls and says afterwards whether one of them
// did not exist. Every server call awaits rpc() directly (no chaining), which
// is what makes replacing it safe.
export function watchMissingFunctions(client: object): () => boolean {
  const target = client as Caller;
  let missing = false;
  const rpc = target.rpc?.bind(client);
  if (rpc) {
    target.rpc = async (...args: never[]) => {
      const result = await rpc(...args);
      const error = (result as { error?: { code?: string } | null }).error;
      if (error?.code === "PGRST202") missing = true;
      return result;
    };
  }
  return () => missing;
}
