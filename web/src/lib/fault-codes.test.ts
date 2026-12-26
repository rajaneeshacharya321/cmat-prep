// @vitest-environment node
// Every word a migration raises must get a named answer (t606). An unknown one
// becomes a 502 server_error, which the browser retries for as long as it lasts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createAttemptClient, type FetchLike } from "./attempt-client";
import { saveAnswers } from "./attempts-api";

const lib = fileURLToPath(new URL(".", import.meta.url));
const src = join(lib, "..");
const migrations = join(lib, "../../../supabase/migrations");

// Raised by the database, named nowhere in the app, and why that is right.
const UNANSWERED: Record<string, string> = {
  consents_append_only: "guards rows that no route changes or removes",
  not_finished: "no app code calls attempt_section_scores",
  too_many_sheets: "background sheet sync; the browser keeps its own copy",
};

function raised(): string[] {
  const words = new Set<string>();
  for (const file of readdirSync(migrations)) {
    const sql = readFileSync(join(migrations, file), "utf8");
    for (const match of sql.matchAll(/raise exception '([a-z0-9_]+)'/g)) {
      words.add(match[1]);
    }
  }
  return [...words].sort();
}

const appCode = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .map((name) => readFileSync(join(src, name), "utf8"))
  .join("\n");

const named = (word: string) => new RegExp(`\\b${word}\\b`).test(appCode);

describe("database refusals", () => {
  it("are all answered by name or listed with a reason", () => {
    const words = raised();
    expect(words).toContain("too_many_operations");
    expect(words.filter((w) => !named(w) && !(w in UNANSWERED))).toEqual([]);
  });

  it("lists nothing that is answered or no longer raised", () => {
    const words = raised();
    expect(
      Object.keys(UNANSWERED).filter((w) => named(w) || !words.includes(w)),
    ).toEqual([]);
  });
});

const ID = "11111111-1111-4111-8111-111111111111";

describe("the cap on saved changes", () => {
  it("is named by the answers call, not called a server fault", async () => {
    const supabase = {
      rpc: async () => ({
        data: null,
        error: { message: "too_many_operations", code: "P0001" },
      }),
    } as unknown as Parameters<typeof saveAnswers>[0];
    const result = await saveAnswers(supabase, ID, {
      answers: [
        {
          position: 0,
          chosen: 1,
          flagged: false,
          seq: 1,
          baseRevision: 0,
          clientId: ID,
          operationId: ID,
        },
      ],
    });
    expect(result).toEqual({
      status: 409,
      body: { error: "too_many_operations" },
    });
  });

  it("does not stop the student from submitting", async () => {
    const view = {
      id: ID,
      test: "sample",
      title: "Sample",
      status: "in_progress",
      startedAt: "2026-12-16T10:00:00Z",
      endsAt: "2026-12-16T10:10:00Z",
      serverNow: "2026-12-16T10:00:00Z",
      timingTracked: false,
      currentPosition: 0,
      positionRevision: 0,
      questions: [
        {
          position: 0,
          section: "verbal",
          stem: "Question",
          options: ["a", "b", "c", "d"],
          chosen: null,
          flagged: false,
          seq: 0,
          revision: 0,
        },
      ],
      result: null,
    };
    const done = {
      ...view,
      status: "submitted",
      result: {
        score: 0,
        correct: 0,
        wrong: 0,
        blank: 1,
        sections: { verbal: { total: 1, correct: 0, wrong: 0, blank: 1 } },
        submittedAt: "2026-12-16T10:05:00Z",
      },
      questions: [{ ...view.questions[0], correct: 1 }],
    };
    const replies = [
      { status: 200, body: view },
      { status: 409, body: { error: "too_many_operations" } },
      { status: 200, body: done },
    ];
    const urls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      urls.push(url);
      const next = replies.shift();
      if (!next) throw new Error("unexpected call " + url);
      return { status: next.status, json: async () => next.body };
    };
    const client = createAttemptClient({ fetch: fetchLike });
    await client.start("sample");
    client.answer(0, 1, false);
    await expect(client.submit()).resolves.toMatchObject({
      status: "submitted",
    });
    expect(urls.at(-1)).toMatch(/\/submit$/);
    expect(replies).toEqual([]);
  });
});
