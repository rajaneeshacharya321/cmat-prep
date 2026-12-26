import type { SupabaseClient } from "@supabase/supabase-js";

type Auth = SupabaseClient["auth"];

export type TotpFactor = {
  id: string;
  friendlyName: string;
  status: "verified" | "unverified";
};

export type MfaSnapshot = {
  factors: TotpFactor[];
  currentLevel: string | null;
  nextLevel: string | null;
};

export type TotpEnrollment = {
  id: string;
  qrCode: string;
  secret: string;
  uri: string;
};

export async function readMfaSnapshot(auth: Auth): Promise<MfaSnapshot> {
  const [factors, assurance] = await Promise.all([
    auth.mfa.listFactors(),
    auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (factors.error) throw factors.error;
  if (assurance.error) throw assurance.error;

  return {
    factors: factors.data.all
      .filter((factor) => factor.factor_type === "totp")
      .map((factor) => ({
        id: factor.id,
        friendlyName: factor.friendly_name || "Authenticator",
        status: factor.status,
      })),
    currentLevel: assurance.data.currentLevel,
    nextLevel: assurance.data.nextLevel,
  };
}

export async function beginTotpEnrollment(
  auth: Auth,
  friendlyName: string,
): Promise<TotpEnrollment> {
  const name = friendlyName.trim();
  if (!name || name.length > 64) {
    throw new Error("Give this authenticator a name of 1 to 64 characters.");
  }
  const { data, error } = await auth.mfa.enroll({
    factorType: "totp",
    friendlyName: name,
  });
  if (error) throw error;
  return {
    id: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

export async function verifyTotp(
  auth: Auth,
  factorId: string,
  code: string,
): Promise<void> {
  if (!/^\d{6}$/.test(code)) {
    throw new Error("Enter the six-digit code from your authenticator.");
  }
  const { error } = await auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}

export async function cancelTotpEnrollment(
  auth: Auth,
  factor: TotpFactor,
): Promise<void> {
  if (factor.status !== "unverified") {
    throw new Error("Only an unfinished authenticator setup can be cancelled.");
  }
  const { error } = await auth.mfa.unenroll({ factorId: factor.id });
  if (error) throw error;
}

export async function removeTotpFactor(
  auth: Auth,
  factorId: string,
  snapshot: MfaSnapshot,
): Promise<MfaSnapshot> {
  const verified = snapshot.factors.filter(
    (factor) => factor.status === "verified",
  );
  if (snapshot.currentLevel !== "aal2") {
    throw new Error(
      "Verify an authenticator before changing enrolled devices.",
    );
  }
  if (
    verified.length < 2 ||
    !verified.some((factor) => factor.id === factorId)
  ) {
    throw new Error(
      "Keep at least one verified backup authenticator enrolled.",
    );
  }
  const { error } = await auth.mfa.unenroll({ factorId });
  if (error) throw error;
  const refreshed = await auth.refreshSession();
  if (refreshed.error) throw refreshed.error;
  return readMfaSnapshot(auth);
}

export function needsTotpChallenge(snapshot: MfaSnapshot): boolean {
  return snapshot.nextLevel === "aal2" && snapshot.currentLevel !== "aal2";
}

export function canAddTotpFactor(snapshot: MfaSnapshot): boolean {
  return (
    snapshot.factors.every((factor) => factor.status !== "verified") ||
    snapshot.currentLevel === "aal2"
  );
}
