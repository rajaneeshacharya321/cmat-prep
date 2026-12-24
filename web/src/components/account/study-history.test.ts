import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  attemptStatusLabel,
  StudyHistoryView,
  summarizeActivity,
  type StudyHistoryViewProps,
} from "./study-history";
import { HistoryError } from "@/lib/history-client";

const empty = (
  overrides: Partial<StudyHistoryViewProps> = {},
): StudyHistoryViewProps => ({
  accounts: true,
  signedIn: true,
  loading: false,
  history: null,
  activity: null,
  historyError: null,
  activityError: null,
  loadingMore: false,
  onRetry: vi.fn(),
  onLoadMore: vi.fn(),
  ...overrides,
});

const render = (props: StudyHistoryViewProps) =>
  renderToStaticMarkup(createElement(StudyHistoryView, props));

describe("study history presentation", () => {
  it("explains that server history is not available before accounts open", () => {
    const html = render(empty({ accounts: false, signedIn: false }));
    expect(html).toContain("Server-backed attempts and activity");
    expect(html).toContain("once accounts are open");
  });

  it("asks a signed-out student to sign in", () => {
    const html = render(empty({ signedIn: false }));
    expect(html).toContain('href="/sign-in?next=%2Faccount"');
    expect(html).toContain("past attempts and study activity");
  });

  it("announces loading", () => {
    const html = render(empty({ loading: true }));
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading your study history");
  });

  it("shows an empty history and a way to find tests", () => {
    const html = render(empty({ history: { items: [], next: null } }));
    expect(html).toContain("No server tests yet");
    expect(html).toContain('href="/tests"');
  });

  it("shows the 30-day activity totals and recent practice days", () => {
    const html = render(
      empty({
        activity: {
          today: "2026-12-24",
          currentStreak: 2,
          longestStreak: 5,
          days: [
            { day: "2026-12-22", questions: 4, attempts: 1, minutes: 10 },
            { day: "2026-12-23", questions: 0, attempts: 0, minutes: 0 },
            { day: "2026-12-24", questions: 12, attempts: 2, minutes: 25 },
          ],
        },
      }),
    );
    expect(html).toContain("Your last 30 days");
    expect(html).toContain("Current streak: 2 days");
    expect(html).toContain("Longest: 5 days");
    expect(html).toContain("Recent study days");
    expect(html).toContain("12 questions · 25 min");
  });

  it("shows only safe attempt fields and links to the existing attempt route", () => {
    const item = {
      id: "11111111-1111-1111-1111-111111111111",
      test: "dev-roundtrip",
      title: "Practice mock",
      status: "submitted" as const,
      startedAt: "2026-12-21T01:00:00Z",
      submittedAt: "2026-12-21T01:30:00Z",
      score: 7,
      total: 10,
      answerKey: "must not be rendered",
    };
    const html = render(empty({ history: { items: [item], next: null } }));
    expect(html).toContain("Practice mock");
    expect(html).toContain("Submitted");
    expect(html).toContain("7/10");
    expect(html).toContain(
      'href="/tests/11111111-1111-1111-1111-111111111111"',
    );
    expect(html).not.toContain("must not be rendered");
  });

  it("offers a retry for retryable errors", () => {
    const error = new HistoryError("offline", 0);
    const html = render(empty({ historyError: error }));
    expect(html).toContain("No connection");
    expect(html).toContain(">Retry</button>");
  });

  it("offers older attempts when a cursor is present", () => {
    const html = render(
      empty({
        history: {
          items: [],
          next: "2026-12-21T01:00:00.123456Z",
        },
      }),
    );
    expect(html).toContain("Load older attempts");
  });
});

describe("study history summaries", () => {
  it("totals active days, questions, attempts and minutes", () => {
    expect(
      summarizeActivity({
        today: "2026-12-24",
        currentStreak: 2,
        longestStreak: 5,
        days: [
          { day: "2026-12-23", questions: 12, attempts: 1, minutes: 25 },
          { day: "2026-12-24", questions: 0, attempts: 0, minutes: 0 },
          { day: "2026-12-22", questions: 4, attempts: 2, minutes: 10 },
        ],
      }),
    ).toEqual({
      activeDays: 2,
      questions: 16,
      attempts: 3,
      minutes: 35,
    });
  });

  it("labels all server attempt states", () => {
    expect(attemptStatusLabel("in_progress")).toBe("In progress");
    expect(attemptStatusLabel("submitted")).toBe("Submitted");
    expect(attemptStatusLabel("expired")).toBe("Time expired");
  });
});
