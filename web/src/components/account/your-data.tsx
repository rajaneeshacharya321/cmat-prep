"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  closeAccount,
  deleteMyAccountData,
  downloadMyData,
} from "@/lib/account-client";
import {
  CLOSE_CONFIRMATION,
  DELETE_CONFIRMATION,
  EXPORT_FILENAME,
} from "@/lib/account-words";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  network: "No connection. Check it, then retry.",
};
const problem = (code: string) =>
  PROBLEMS[code] ?? "Something went wrong on our side. Try again.";

function save(text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = EXPORT_FILENAME;
  link.click();
  URL.revokeObjectURL(url);
}

// Download or delete what an account holds (T-035).
export function YourData({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();
  const [typed, setTyped] = useState("");
  const [closing, setClosing] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!accounts) {
    return (
      <p className="mt-6 text-muted-foreground">
        Accounts are not open yet. Your sheets stay in this browser only.
      </p>
    );
  }
  if (!signedIn) {
    return (
      <p className="mt-6 text-muted-foreground">
        <Link className="underline underline-offset-4" href="/sign-in">
          Sign in
        </Link>{" "}
        to download or delete what your account holds.
      </p>
    );
  }

  const download = async () => {
    setBusy(true);
    setMessage("");
    const result = await downloadMyData();
    if (result.ok) save(result.value);
    setMessage(result.ok ? "Your file is ready." : problem(result.error));
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    setMessage("");
    const result = await deleteMyAccountData();
    if (result.ok) setTyped("");
    setMessage(result.ok ? "Your data is deleted." : problem(result.error));
    setBusy(false);
  };

  const close = async () => {
    setBusy(true);
    setMessage("");
    const result = await closeAccount();
    // A full load, so nothing on this page still believes it is signed in.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (result.ok) return window.location.assign("/");
    setMessage(problem(result.error));
    setBusy(false);
  };

  return (
    <>
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Download</h2>
        <p className="mt-2 text-muted-foreground">
          A file with your profile, saved sheets, test attempts, bookmarks,
          question reports and consent records.
        </p>
        <Button className="mt-4" disabled={busy} onClick={download}>
          Download my data
        </Button>
      </section>
      <section className="mt-10">
        <h2 className="text-lg font-semibold">Delete</h2>
        <p className="mt-2 text-muted-foreground">
          Removes your saved study data from your account and this browser. It
          cannot be undone. Your sign-in itself stays; to remove that too, close
          your account below.
        </p>
        <label className="mt-4 block text-sm">
          Type “{DELETE_CONFIRMATION}” to confirm
          <input
            className="mt-1 block w-full rounded-md border bg-background px-3 py-2"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
          />
        </label>
        <Button
          className="mt-3"
          variant="destructive"
          disabled={busy || typed.trim() !== DELETE_CONFIRMATION}
          onClick={remove}
        >
          Delete my data
        </Button>
      </section>
      <section className="mt-10">
        <h2 className="text-lg font-semibold">Close your account</h2>
        <p className="mt-2 text-muted-foreground">
          Removes your study data and your sign-in, including your email
          address. It cannot be undone. Download your data first if you want a
          copy.
        </p>
        <label className="mt-4 block text-sm">
          Type “{CLOSE_CONFIRMATION}” to confirm
          <input
            className="mt-1 block w-full rounded-md border bg-background px-3 py-2"
            value={closing}
            onChange={(event) => setClosing(event.target.value)}
            autoComplete="off"
          />
        </label>
        <Button
          className="mt-3"
          variant="destructive"
          disabled={busy || closing.trim() !== CLOSE_CONFIRMATION}
          onClick={close}
        >
          Close my account
        </Button>
      </section>
      <p className="mt-6" role="status">
        {message}
      </p>
    </>
  );
}
