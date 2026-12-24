"use client";

import { useEffect, useState } from "react";

import { noticeFeed, type NoticeFeed } from "@/lib/notices";
import { fetchNotices } from "@/lib/notices-client";

export function NoticeList({ accounts }: { accounts: boolean }) {
  const [feed, setFeed] = useState<NoticeFeed | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!accounts) return;
    let current = true;
    fetchNotices().then((answer) => {
      if (!current) return;
      if (answer.ok) setFeed(noticeFeed(answer.value, Date.now()));
      else setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [accounts]);

  const empty = !accounts || (feed !== null && feed.entries.length === 0);
  if (empty) {
    return <p className="mt-6 text-muted-foreground">No notices yet.</p>;
  }
  if (feed === null) {
    return (
      <p className="mt-6" role="status">
        {failed ? "Notices could not be loaded. Try again later." : "Loading…"}
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-4">
      {feed.entries.map((notice) => (
        <li key={notice.id} className="rounded-md border p-4">
          <h2 className="font-semibold break-words">{notice.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Published {notice.publishedOn}
            {notice.eventOn ? ` · date announced: ${notice.eventOn}` : ""}
            {notice.past ? " (past)" : ""} · checked {notice.checkedOn}
          </p>
          {notice.needsRecheck && (
            <p className="mt-1 text-sm font-medium">
              Not checked lately. Confirm it at the source.
            </p>
          )}
          <a
            className="mt-2 inline-block underline underline-offset-4"
            href={notice.sourceUrl}
            rel="noopener noreferrer"
          >
            Source
            <span className="sr-only"> for {notice.title}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
