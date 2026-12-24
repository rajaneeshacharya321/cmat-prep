// Signing in with the code from the email (T-227). The emailed link only works
// in the browser that asked for it, so a mail app that opens its own browser
// leaves the student signed out. The code is typed where they started.

// Supabase codes are 6 to 10 digits, as set in the project. People paste them
// with spaces or a dash.
export function cleanCode(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, "");
  return /^\d{6,10}$/.test(digits) ? digits : null;
}

type CodeClient = {
  auth: {
    verifyOtp: (params: {
      email: string;
      token: string;
      type: "email";
    }) => Promise<{ error: { status?: number } | null }>;
  };
};

export type CodeResult = "ok" | "bad_code" | "rate_limited" | "failed";

export async function signInWithCode(
  client: CodeClient,
  email: string,
  typed: string,
): Promise<CodeResult> {
  const token = cleanCode(typed);
  if (!token) return "bad_code";
  try {
    const { error } = await client.auth.verifyOtp({
      email: email.trim(),
      token,
      type: "email",
    });
    if (!error) return "ok";
    if (error.status === 429) return "rate_limited";
    // Wrong and out-of-date codes are both 4xx and are not told apart.
    return error.status && error.status < 500 ? "bad_code" : "failed";
  } catch {
    return "failed";
  }
}
