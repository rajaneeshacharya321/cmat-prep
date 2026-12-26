import { describe, expect, it, vi } from "vitest";

import {
  beginTotpEnrollment,
  canAddTotpFactor,
  cancelTotpEnrollment,
  needsTotpChallenge,
  readMfaSnapshot,
  removeTotpFactor,
  verifyTotp,
  type MfaSnapshot,
} from "./mfa";

function fakeAuth() {
  const auth = {
    mfa: {
      listFactors: vi.fn(async () => ({
        data: {
          all: [
            {
              id: "factor-1",
              friendly_name: "Primary",
              factor_type: "totp",
              status: "verified",
              created_at: "2026-12-24T00:00:00Z",
              updated_at: "2026-12-24T00:00:00Z",
            },
            {
              id: "phone-1",
              friendly_name: "Phone",
              factor_type: "phone",
              status: "verified",
              created_at: "2026-12-24T00:00:00Z",
              updated_at: "2026-12-24T00:00:00Z",
            },
          ],
          totp: [],
          phone: [],
        },
        error: null,
      })),
      getAuthenticatorAssuranceLevel: vi.fn(async () => ({
        data: { currentLevel: "aal1", nextLevel: "aal2" },
        error: null,
      })),
      enroll: vi.fn(async () => ({
        data: {
          id: "new-factor",
          totp: {
            qr_code: "data:image/svg+xml,qr",
            secret: "private-secret",
            uri: "otpauth://totp/CMAT",
          },
        },
        error: null,
      })),
      challengeAndVerify: vi.fn(async () => ({ data: {}, error: null })),
      unenroll: vi.fn(async ({ factorId }: { factorId: string }) => ({
        data: { id: factorId },
        error: null,
      })),
    },
    refreshSession: vi.fn(async () => ({ data: { session: {} }, error: null })),
  };
  return auth;
}

const client = (auth: ReturnType<typeof fakeAuth>) =>
  auth as unknown as Parameters<typeof readMfaSnapshot>[0];

describe("Supabase TOTP MFA helpers", () => {
  it("reads only TOTP factors and the current assurance levels", async () => {
    const auth = fakeAuth();
    const snapshot = await readMfaSnapshot(client(auth));
    expect(snapshot).toEqual({
      factors: [
        { id: "factor-1", friendlyName: "Primary", status: "verified" },
      ],
      currentLevel: "aal1",
      nextLevel: "aal2",
    });
    expect(needsTotpChallenge(snapshot)).toBe(true);
    expect(canAddTotpFactor(snapshot)).toBe(false);
  });

  it("enrolls a named TOTP factor and returns its setup material", async () => {
    const auth = fakeAuth();
    await expect(
      beginTotpEnrollment(client(auth), "  Backup phone  "),
    ).resolves.toEqual({
      id: "new-factor",
      qrCode: "data:image/svg+xml,qr",
      secret: "private-secret",
      uri: "otpauth://totp/CMAT",
    });
    expect(auth.mfa.enroll).toHaveBeenCalledWith({
      factorType: "totp",
      friendlyName: "Backup phone",
    });
    await expect(beginTotpEnrollment(client(auth), " ")).rejects.toThrow(
      "1 to 64 characters",
    );
  });

  it("requires a six-digit code before challenging a factor", async () => {
    const auth = fakeAuth();
    await expect(verifyTotp(client(auth), "factor-1", "12345")).rejects.toThrow(
      "six-digit code",
    );
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
    await verifyTotp(client(auth), "factor-1", "123456");
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: "factor-1",
      code: "123456",
    });
  });

  it("only cancels an unfinished factor enrollment", async () => {
    const auth = fakeAuth();
    await cancelTotpEnrollment(client(auth), {
      id: "pending",
      friendlyName: "Pending",
      status: "unverified",
    });
    expect(auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: "pending" });
    await expect(
      cancelTotpEnrollment(client(auth), {
        id: "factor-1",
        friendlyName: "Primary",
        status: "verified",
      }),
    ).rejects.toThrow("unfinished");
  });

  it("requires AAL2 and a second verified factor before removal", async () => {
    const auth = fakeAuth();
    const one: MfaSnapshot = {
      factors: [
        { id: "factor-1", friendlyName: "Primary", status: "verified" },
      ],
      currentLevel: "aal2",
      nextLevel: "aal2",
    };
    await expect(
      removeTotpFactor(client(auth), "factor-1", {
        ...one,
        currentLevel: "aal1",
      }),
    ).rejects.toThrow("Verify an authenticator");
    await expect(
      removeTotpFactor(client(auth), "factor-1", one),
    ).rejects.toThrow("at least one verified backup");
    expect(auth.mfa.unenroll).not.toHaveBeenCalled();

    const two: MfaSnapshot = {
      ...one,
      factors: [
        ...one.factors,
        { id: "factor-2", friendlyName: "Backup", status: "verified" },
      ],
    };
    const updated = await removeTotpFactor(client(auth), "factor-1", two);
    expect(auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: "factor-1" });
    expect(auth.refreshSession).toHaveBeenCalledOnce();
    expect(updated.factors).toHaveLength(1);
  });
});
