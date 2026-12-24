import type { Metadata } from "next";
import Link from "next/link";

import { SiteChrome } from "@/components/look/site-chrome";
import { brand } from "@/lib/brand";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata({
    title: `Privacy and your data | ${brand.name}`,
    description:
      "A plain-language explanation of browser data, account exports, deletion and question reports in CMAT.",
    path: "/privacy",
  }),
};

export default function PrivacyPage() {
  return (
    <>
      <SiteChrome current="desk" />
      <main className="mx-auto w-full max-w-3xl px-6 py-16">
        <p className="text-sm text-muted-foreground">Your data</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          Privacy and your CMAT data
        </h1>
        <p className="mt-4 text-muted-foreground">
          This page describes the data controls currently available in CMAT. It
          is a practical feature summary, not a complete privacy policy.
        </p>

        <section className="mt-10 space-y-3">
          <h2 className="text-xl font-semibold">
            Using CMAT without an account
          </h2>
          <p>
            While you are not signed in, practice data stays in this browser. It
            is not part of a signed-in account export and may not be available
            on another browser or device.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="text-xl font-semibold">Data in a signed-in account</h2>
          <p>
            Depending on the features you use, the account can hold your study
            profile and exam date, saved sheets, test attempts and the answers
            you gave with the time spent on each question, bookmarks,
            mistake-notebook progress, question reports and consent records.
          </p>
          <p>
            The JSON export contains the account&apos;s server-stored data. It
            does not contain answer keys, explanations, question stems or
            options, and it does not include another student&apos;s data.
            Browser-only guest data is not a server record and is not included
            in that export.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="text-xl font-semibold">Download, delete or close</h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Download my data</strong> creates a JSON file of the
              server-stored data described above.
            </li>
            <li>
              <strong>Delete my data</strong> removes the account&apos;s saved
              study data but keeps the sign-in account.
            </li>
            <li>
              <strong>Close my account</strong> removes the saved study data and
              the sign-in account. This cannot be undone; download a copy first
              if you want one.
            </li>
          </ul>
          <p>
            After a successful delete or account closure, CMAT also clears its
            saved study keys from that browser. If the server refuses the
            request, the browser copy is left in place.
          </p>
          <p>
            These controls are on the{" "}
            <Link className="underline underline-offset-4" href="/account">
              Your data
            </Link>{" "}
            page.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="text-xl font-semibold">Question reports</h2>
          <p>
            You can report a problem with a question after an attempt. The
            report includes the question reference and any note you choose to
            add. Reports appear in the editor-only review queue so an editor can
            review them.
          </p>
        </section>

        <p className="mt-10 border-t pt-5 text-sm text-muted-foreground">
          This summary does not describe backup schedules, retention periods or
          third-party service policies. Those details are not specified here.
        </p>
      </main>
    </>
  );
}
