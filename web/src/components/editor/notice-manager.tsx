"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  deleteNotice,
  fetchEditorNotices,
  saveNotice,
  type EditorNotice,
} from "@/lib/notices-client";
import { useSignedIn } from "@/lib/supabase/use-signed-in";
import { dateProblems } from "@/lib/stale-dates";

const PROBLEMS: Record<string, string> = {
  not_signed_in: "Your sign-in has ended. Sign in again, then retry.",
  not_editor: "This page is for editors only.",
  editor_mfa_required:
    "Verify an authenticator in Account security before using editor tools.",
  not_set_up: "The database has not been updated for this page yet.",
  bad_input: "Check the title, the https source link and both dates.",
  too_many_notices: "200 notices are stored. Delete an old one first.",
  rate_limited: "Too many tries. Wait a minute, then retry.",
  network: "No connection. Check it, then retry.",
};
const problem = (code: string) =>
  PROBLEMS[code] ?? "Something went wrong on our side. Try again.";

const BLANK = {
  id: undefined as string | undefined,
  title: "",
  sourceUrl: "",
  publishedOn: "",
  checkedOn: "",
  eventOn: "",
  published: false,
};
const FIELDS = [
  ["title", "Title", "text"],
  ["sourceUrl", "Source link (https)", "url"],
  ["publishedOn", "Published by the source on", "date"],
  ["checkedOn", "Checked against the source on", "date"],
  ["eventOn", "Date it announces (optional)", "date"],
] as const;

export function NoticeManager({ accounts }: { accounts: boolean }) {
  const signedIn = useSignedIn();
  const [notices, setNotices] = useState<EditorNotice[] | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [draft, setDraft] = useState(BLANK);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const [asked, setAsked] = useState("");

  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    fetchEditorNotices().then((answer) => {
      if (!current) return;
      if (answer.ok) {
        setCheckedAt(Date.now());
        setNotices(answer.value);
      } else setMessage(problem(answer.error));
    });
    return () => {
      current = false;
    };
  }, [signedIn, round]);

  if (!accounts) {
    return (
      <p className="mt-6 text-muted-foreground">Accounts are not open yet.</p>
    );
  }
  if (!signedIn) {
    return (
      <p className="mt-6 text-muted-foreground">
        <Link
          className="underline underline-offset-4"
          href="/sign-in?next=%2Fadmin%2Fnotices"
        >
          Sign in
        </Link>{" "}
        with an editor account.
      </p>
    );
  }

  const done = async (
    work: Promise<{ ok: boolean; error?: string }>,
    said: string,
  ) => {
    setBusy(true);
    const answer = await work;
    if (answer.ok) {
      setDraft(BLANK);
      setRound((n) => n + 1);
    }
    setMessage(answer.ok ? said : problem(answer.error ?? ""));
    setBusy(false);
  };

  return (
    <>
      <section className="mt-6 space-y-3">
        <h2 className="text-lg font-semibold">
          {draft.id ? "Change a notice" : "New notice"}
        </h2>
        {FIELDS.map(([key, label, type]) => (
          <label key={key} className="block text-sm">
            {label}
            <input
              type={type}
              className="mt-1 block w-full rounded-md border bg-background px-3 py-2"
              value={draft[key]}
              onChange={(event) =>
                setDraft({ ...draft, [key]: event.target.value })
              }
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.published}
            onChange={(event) =>
              setDraft({ ...draft, published: event.target.checked })
            }
          />
          Show to everyone
        </label>
        <div className="flex gap-2">
          <Button
            disabled={busy}
            onClick={() =>
              done(
                saveNotice({ ...draft, eventOn: draft.eventOn || undefined }),
                "Saved.",
              )
            }
          >
            Save
          </Button>
          {draft.id && (
            <Button variant="outline" onClick={() => setDraft(BLANK)}>
              Cancel
            </Button>
          )}
        </div>
        <p role="status">{message}</p>
      </section>
      <ul className="mt-8 space-y-3">
        {notices?.map((notice) => (
          <li key={notice.id} className="rounded-md border p-4">
            <p className="font-semibold break-words">{notice.title}</p>
            <p className="text-sm text-muted-foreground">
              {notice.publishedOn} · {notice.published ? "shown" : "hidden"}
            </p>
            {dateProblems(notice, checkedAt).includes("stale") && (
              <p className="text-sm font-medium">Source needs rechecking.</p>
            )}
            {dateProblems(notice, checkedAt).includes("event-passed") && (
              <p className="text-sm text-muted-foreground">
                Announced date has passed.
              </p>
            )}
            <div className="mt-2 flex gap-2">
              <Button
                variant="outline"
                aria-label={`Change ${notice.title}`}
                onClick={() =>
                  setDraft({ ...notice, eventOn: notice.eventOn ?? "" })
                }
              >
                Change
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                aria-label={`${asked === notice.id ? "Confirm delete" : "Delete"} ${notice.title}`}
                onClick={() => {
                  if (asked !== notice.id) return setAsked(notice.id);
                  done(deleteNotice(notice.id), "Deleted.");
                }}
              >
                {asked === notice.id ? "Confirm delete" : "Delete"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
