import type { CSSProperties } from "react";
import Link from "next/link";

export function SavedQuestionsCard() {
  return (
    <section
      className="desk-card"
      data-card="saved-questions"
      aria-labelledby="desk-saved-questions"
      style={{ "--i": 7 } as CSSProperties}
    >
      <h2 id="desk-saved-questions">Saved questions</h2>
      <p className="desk-sub">
        Questions you bookmark while reviewing a server test are collected on
        your history page.
      </p>
      <p className="desk-row">
        <Link className="desk-btn" href="/history">
          View saved questions
        </Link>
      </p>
    </section>
  );
}
