import Link from "next/link";

import { Logo } from "@/components/look/logo";
import { PracticeRunner } from "@/components/practice/practice-runner";

const MODES: {
  name: string;
  detail: string;
  href?: string;
  note?: string;
}[] = [
  {
    name: "Learn",
    detail: "Instant marking and a full explanation after each question.",
    note: "Start above",
  },
  {
    name: "Timed drill",
    detail: "Sets of 10 or 20 questions against the clock.",
    note: "Tick Timed above",
  },
  {
    name: "Mixed practice",
    detail: "Switch between sections instead of knowing the method in advance.",
    note: "Start above",
  },
  {
    name: "Weak section",
    detail: "Practise the section where your tests show the lowest score.",
    note: "Appears above once you have finished tests",
  },
  {
    name: "Mistakes only",
    detail: "Retry questions you got wrong or left blank.",
    href: "/mistakes",
  },
  {
    name: "Bookmarks",
    detail: "Revisit questions you have saved.",
    href: "/bookmarks",
  },
];
export function PracticeHub() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex items-center justify-between gap-4">
        <Logo />
        <nav className="flex items-center gap-2" aria-label="Practice links">
          <Link
            className="rounded-md border px-3 py-2 text-sm font-medium"
            href="/bookmarks"
          >
            Saved questions
          </Link>
          <Link
            className="rounded-md border px-3 py-2 text-sm font-medium"
            href="/dashboard"
          >
            Your desk
          </Link>
        </nav>
      </header>

      <div className="mt-10 max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Practice
        </p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">
          Build confidence one question at a time
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Practise one section or a mix. Each answer is marked straight away,
          with the working shown.
        </p>
      </div>

      <PracticeRunner />
      <p className="mt-4 text-sm">
        <Link className="underline" href="/sample" prefetch={false}>
          Try the separate sample test
        </Link>
      </p>
      <section className="mt-10" aria-labelledby="practice-modes-title">
        <h2 id="practice-modes-title" className="text-xl font-semibold">
          Practice modes
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODES.map((mode) => (
            <article className="rounded-xl border p-4" key={mode.name}>
              <h3 className="font-semibold">{mode.name}</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {mode.detail}
              </p>
              {mode.href ? (
                <Link
                  className="mt-4 inline-block text-sm font-medium underline"
                  href={mode.href}
                >
                  Open
                </Link>
              ) : (
                <p className="mt-4 text-xs font-medium text-muted-foreground">
                  {mode.note}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
