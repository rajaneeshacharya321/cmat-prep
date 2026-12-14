import Link from "next/link";
import type { Ref } from "react";

import { GoogleButton } from "./google-button";

// The invitation after a scan (D-038): the sheet is already kept in this
// browser, and signing in is offered, never required. Only real values go on
// the card: no made-up roll number.
export function AdmitSlip({
  ref,
  name,
  score,
  total,
  onDismiss,
}: {
  ref: Ref<HTMLElement>;
  name: string;
  score: number;
  total: number;
  onDismiss: () => void;
}) {
  return (
    <aside className="slip" ref={ref} aria-labelledby="slip-title">
      <div className="slip-stub" aria-hidden="true">
        Admit card
      </div>
      <div className="slip-body">
        <h2 id="slip-title">Keep this sheet?</h2>
        <p className="slip-hand">Your desk is waiting.</p>
        <dl>
          {name ? (
            <div>
              <dt>Name</dt>
              <dd className="slip-name">{name}</dd>
            </div>
          ) : null}
          <div>
            <dt>This sheet</dt>
            <dd>
              {score} out of {total}
            </dd>
          </div>
          <div>
            <dt>Kept in</dt>
            <dd>this browser</dd>
          </div>
        </dl>
        <GoogleButton href="/sign-in" />
        <p className="slip-alts">
          <Link href="/sign-in">or use email</Link>
          <button type="button" onClick={onDismiss}>
            No thanks, keep practising
          </button>
        </p>
      </div>
    </aside>
  );
}
