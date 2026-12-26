"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

import {
  beginTotpEnrollment,
  canAddTotpFactor,
  cancelTotpEnrollment,
  needsTotpChallenge,
  readMfaSnapshot,
  removeTotpFactor,
  verifyTotp,
  type MfaSnapshot,
  type TotpEnrollment,
  type TotpFactor,
} from "@/lib/mfa";
import { authConfig } from "@/lib/supabase/config";
import { loadBrowserAuthClient } from "@/lib/supabase/session";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const field = "mt-1 block w-full rounded-md border bg-background px-3 py-2";

function errorText(error: unknown): string {
  if (
    error instanceof Error &&
    error.message === "Enter the six-digit code from your authenticator."
  ) {
    return error.message;
  }
  if (
    error instanceof Error &&
    error.message === "Give this authenticator a name of 1 to 64 characters."
  ) {
    return error.message;
  }
  if (
    error instanceof Error &&
    [
      "Verify an authenticator before changing enrolled devices.",
      "Keep at least one verified backup authenticator enrolled.",
      "Only an unfinished authenticator setup can be cancelled.",
    ].includes(error.message)
  ) {
    return error.message;
  }
  return "The authenticator request could not be completed. Check the code and try again.";
}

export function SecuritySettings({ enabled }: { enabled: boolean }) {
  const signedIn = useSignedIn();
  const [auth, setAuth] = useState<
    Awaited<ReturnType<typeof loadBrowserAuthClient>>["auth"] | null
  >(null);
  const [snapshot, setSnapshot] = useState<MfaSnapshot | null>(null);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [factorId, setFactorId] = useState("");
  const [friendlyName, setFriendlyName] = useState("Primary authenticator");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const reload = useCallback(async (clientAuth: NonNullable<typeof auth>) => {
    const next = await readMfaSnapshot(clientAuth);
    setSnapshot(next);
    return next;
  }, []);

  useEffect(() => {
    let current = true;
    const config = authConfig();
    void Promise.resolve()
      .then(() => {
        if (!current) return null;
        setAuth(null);
        setSnapshot(null);
        setEnrollment(null);
        setCode("");
        setFactorId("");
        setError("");
        if (!enabled || !signedIn) {
          setLoading(false);
          return null;
        }
        setLoading(true);
        if (!config) throw new Error("Accounts are not configured.");
        return loadBrowserAuthClient(config);
      })
      .then(async (client) => {
        if (!current || !client) return;
        setAuth(client.auth);
        await reload(client.auth);
      })
      .catch(() => {
        if (current) setError("Could not load your authenticator settings.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [enabled, signedIn, reload]);

  const verified =
    snapshot?.factors.filter((factor) => factor.status === "verified") ?? [];
  const pending =
    snapshot?.factors.filter((factor) => factor.status === "unverified") ?? [];
  const selectedFactorId = verified.some((factor) => factor.id === factorId)
    ? factorId
    : (verified[0]?.id ?? "");

  async function startEnrollment() {
    if (!auth) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const next = await beginTotpEnrollment(auth, friendlyName);
      setEnrollment(next);
      setCode("");
      await reload(auth);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function verifyEnrollment() {
    if (!auth || !enrollment) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await verifyTotp(auth, enrollment.id, code.trim());
      setEnrollment(null);
      setCode("");
      await reload(auth);
      setMessage("Authenticator verified. Keep a second device as a backup.");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function verifyExisting() {
    if (!auth || !selectedFactorId) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await verifyTotp(auth, selectedFactorId, code.trim());
      setCode("");
      await reload(auth);
      setMessage(
        "Authenticator verified. Editor tools are now unlocked for this session.",
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function cancelEnrollment(factor: TotpFactor) {
    if (!auth) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await cancelTotpEnrollment(auth, factor);
      if (enrollment?.id === factor.id) setEnrollment(null);
      await reload(auth);
      setMessage("Unfinished authenticator setup cancelled.");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function removeFactor(factor: TotpFactor) {
    if (!auth || !snapshot) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const next = await removeTotpFactor(auth, factor.id, snapshot);
      setSnapshot(next);
      setMessage(
        "Authenticator removed. At least one verified backup remains.",
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  const canAdd =
    snapshot !== null &&
    canAddTotpFactor(snapshot) &&
    pending.length === 0 &&
    enrollment === null;

  return (
    <section
      id="security-settings"
      className="mt-10 border-t pt-8"
      aria-labelledby="security-settings-title"
    >
      <h2 id="security-settings-title" className="text-lg font-semibold">
        Account security
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Use an authenticator app for time-based one-time passwords. Editor tools
        require a verified second factor; student sign-in remains unchanged.
      </p>

      {!enabled ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Accounts are not open yet.
        </p>
      ) : !signedIn ? (
        <p className="mt-3 text-sm">
          <Link
            className="underline underline-offset-4"
            href="/sign-in?next=%2Faccount"
          >
            Sign in
          </Link>{" "}
          to manage your authenticators.
        </p>
      ) : loading ? (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Loading authenticator settings…
        </p>
      ) : error && snapshot === null ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {snapshot && (
            <p className="text-sm" role="status">
              {snapshot.currentLevel === "aal2"
                ? "This session has verified a second factor."
                : verified.length > 0
                  ? "Verify an authenticator to reach the required security level for editor tools."
                  : "No verified authenticator is enrolled yet."}
            </p>
          )}

          {verified.length > 0 && needsTotpChallenge(snapshot!) && (
            <form
              className="space-y-3 rounded-lg border p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void verifyExisting();
              }}
            >
              <h3 className="font-medium">Verify your authenticator</h3>
              {verified.length > 1 ? (
                <label className="block text-sm">
                  Authenticator
                  <select
                    className={field}
                    value={selectedFactorId}
                    onChange={(event) => setFactorId(event.target.value)}
                  >
                    {verified.map((factor) => (
                      <option key={factor.id} value={factor.id}>
                        {factor.friendlyName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {verified[0].friendlyName}
                </p>
              )}
              <label className="block text-sm">
                Six-digit code
                <input
                  className={field}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                />
              </label>
              <button
                className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
                type="submit"
                disabled={busy || code.length !== 6 || !selectedFactorId}
              >
                Verify
              </button>
            </form>
          )}

          {enrollment && (
            <form
              className="space-y-3 rounded-lg border p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void verifyEnrollment();
              }}
            >
              <h3 className="font-medium">Scan this QR code</h3>
              <p className="text-sm text-muted-foreground">
                Add it to an authenticator app, then enter the six-digit code
                shown there. The secret is displayed only during this setup.
              </p>
              <Image
                className="h-48 w-48 max-w-full rounded bg-white p-2"
                src={enrollment.qrCode}
                alt="QR code for the new authenticator"
                width={192}
                height={192}
                unoptimized
              />
              <p className="text-sm">
                Manual setup key:{" "}
                <code className="break-all">{enrollment.secret}</code>
              </p>
              <label className="block text-sm">
                Six-digit code
                <input
                  className={field}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
                  type="submit"
                  disabled={busy || code.length !== 6}
                >
                  Verify and save
                </button>
                <button
                  className="rounded-md border px-4 py-2 disabled:opacity-50"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void cancelEnrollment({
                      id: enrollment.id,
                      friendlyName,
                      status: "unverified",
                    })
                  }
                >
                  Cancel setup
                </button>
              </div>
            </form>
          )}

          {pending.length > 0 && enrollment === null && (
            <div className="space-y-2 rounded-lg border p-4">
              <h3 className="font-medium">Unfinished setup</h3>
              {pending.map((factor) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2"
                  key={factor.id}
                >
                  <span className="text-sm">{factor.friendlyName}</span>
                  <button
                    className="text-sm underline underline-offset-4 disabled:opacity-50"
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelEnrollment(factor)}
                  >
                    Cancel setup
                  </button>
                </div>
              ))}
              <p className="text-sm text-muted-foreground">
                The QR secret is not stored by this site. Cancel this unfinished
                setup and start again to display a new QR code.
              </p>
            </div>
          )}

          {snapshot && canAdd && (
            <div className="space-y-2">
              <label className="block text-sm">
                New authenticator name
                <input
                  className={field}
                  maxLength={64}
                  value={friendlyName}
                  onChange={(event) => setFriendlyName(event.target.value)}
                />
              </label>
              <button
                className="rounded-md border px-4 py-2 disabled:opacity-50"
                type="button"
                disabled={busy || friendlyName.trim().length === 0}
                onClick={() => void startEnrollment()}
              >
                {verified.length === 0
                  ? "Set up an authenticator"
                  : "Add backup authenticator"}
              </button>
            </div>
          )}

          {verified.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-medium">Verified authenticators</h3>
              {verified.map((factor) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                  key={factor.id}
                >
                  <span className="text-sm">{factor.friendlyName}</span>
                  {verified.length > 1 && snapshot?.currentLevel === "aal2" ? (
                    <button
                      className="text-sm underline underline-offset-4 disabled:opacity-50"
                      type="button"
                      disabled={busy}
                      onClick={() => void removeFactor(factor)}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              ))}
              {verified.length < 2 ? (
                <p className="text-sm text-muted-foreground">
                  Add and verify a second authenticator on another device as a
                  backup before relying on this account for editor work.
                </p>
              ) : null}
            </div>
          )}

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="text-sm" role="status">
              {message}
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            If every authenticator is lost, contact the project owner for a
            verified account-recovery review. Do not share an authenticator
            secret or one-time code with anyone.
          </p>
        </div>
      )}
    </section>
  );
}
