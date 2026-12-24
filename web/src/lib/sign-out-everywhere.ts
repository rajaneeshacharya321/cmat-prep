// Ends the account's sessions on every device (T-396), for a lost or shared
// phone. The header's Sign out ends this browser only. Other devices lose the
// session when their current token runs out, within the hour by default.

type SignOutClient = {
  auth: {
    signOut: (options: {
      scope: "global";
    }) => Promise<{ error: unknown | null }>;
  };
};

// false means nothing was ended: the caller stays signed in and can retry.
export async function signOutEverywhere(
  client: () => Promise<SignOutClient>,
): Promise<boolean> {
  try {
    const supabase = await client();
    const { error } = await supabase.auth.signOut({ scope: "global" });
    return !error;
  } catch {
    return false;
  }
}
