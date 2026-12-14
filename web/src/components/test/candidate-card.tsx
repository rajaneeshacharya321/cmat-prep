"use client";

import { useSyncExternalStore } from "react";

import {
  type Candidate,
  defaultCandidate,
  readCandidate,
  saveCandidate,
  watchCandidate,
} from "@/lib/candidate";

const FIELDS: {
  name: keyof Candidate;
  label: string;
  hint: string;
  auto: string;
}[] = [
  { name: "name", label: "Candidate name", hint: "Full name", auto: "name" },
  {
    name: "roll",
    label: "Roll / symbol no.",
    hint: "Your number",
    auto: "off",
  },
  {
    name: "programme",
    label: "Programme",
    hint: "For example BBA",
    auto: "off",
  },
  { name: "centre", label: "Exam centre", hint: "Your centre", auto: "off" },
];

const never = () => () => {};
const readToday = () =>
  new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

// The top of the question paper: how the two sheets work, and who is sitting it.
// The details stay in this browser (lib/candidate.ts).
export function CandidateCard({
  total,
  minutes,
}: {
  total: number;
  minutes: number;
}) {
  const candidate = useSyncExternalStore(
    watchCandidate,
    readCandidate,
    () => defaultCandidate,
  );
  // Read in the browser only, so the server and the browser never disagree.
  const today = useSyncExternalStore(never, readToday, () => "");
  return (
    <section className="ex-cand" aria-label="Candidate details">
      <p className="ex-cand-facts">{`Demo paper, set A · ${total} questions · ${minutes} minutes · ${today}`}</p>
      <p className="ex-cand-how">
        <b>Question paper.</b> Read the questions here and tick your answers on
        the OMR sheet, as on a paper exam. Ticking on this paper works too.
      </p>
      <div className="ex-cand-grid">
        {FIELDS.map(({ name, label, hint, auto }) => (
          <label key={name}>
            <span>{label}</span>
            <input
              type="text"
              value={candidate[name]}
              placeholder={hint}
              maxLength={60}
              autoComplete={auto}
              spellCheck={false}
              onChange={(event) => saveCandidate(name, event.target.value)}
            />
          </label>
        ))}
      </div>
    </section>
  );
}
