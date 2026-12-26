import { describe, expect, it } from "vitest";

import {
  clearAttemptSnapshot,
  readAttemptSnapshot,
  restoreOfflineAttempt,
  writeAttemptSnapshot,
} from "./attempt-offline-snapshot";
import type { AttemptView } from "./attempt-run";

const attempt = "00000000-0000-4000-8000-000000000001";
const client = "00000000-0000-4000-8000-000000000002";
const now = Date.parse("2026-12-24T12:00:00.000Z");
const view: AttemptView = {
  id: attempt,
  test: "mock-01",
  title: "Mock test",
  status: "in_progress",
  startedAt: "2026-12-24T11:00:00.000Z",
  endsAt: "2026-12-24T13:00:00.000Z",
  serverNow: "2026-12-24T12:00:00.000Z",
  timingTracked: true,
  currentPosition: 2,
  positionRevision: 4,
  questions: [
    {
      position: 0,
      section: "Quantitative Aptitude",
      stem: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      kind: "choice",
      unit: null,
      chosen: 1,
      flagged: false,
      seq: 3,
      revision: 2,
      secondsSpent: 20,
      correct: 1,
      explanation: { answer_line: "Two plus two is four." },
    },
  ],
  result: null,
};

function store() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe("offline attempt snapshots", () => {
  it("stores only the generic in-progress view without keys or explanations", () => {
    const storage = store();
    expect(writeAttemptSnapshot(storage, attempt, client, view, now)).toBe(
      true,
    );
    const raw = [...storage.data.values()][0] ?? "";
    expect(raw).toContain("What is 2 + 2?");
    expect(raw).not.toMatch(/correctNumber|"correct"|explanation|answer_line/);
    expect(readAttemptSnapshot(storage, attempt, client, now)).toMatchObject({
      id: attempt,
      status: "in_progress",
      result: null,
      currentPosition: 2,
    });
  });

  it("advances the server clock by elapsed offline time", () => {
    const storage = store();
    writeAttemptSnapshot(storage, attempt, client, view, now);
    const restored = readAttemptSnapshot(
      storage,
      attempt,
      client,
      now + 90_000,
    );
    expect(restored?.serverNow).toBe("2026-12-24T12:01:30.000Z");
  });

  it("overlays only the current client's unsent answer changes", () => {
    const storage = store();
    writeAttemptSnapshot(storage, attempt, client, view, now);
    const restored = restoreOfflineAttempt(
      storage,
      attempt,
      client,
      [{ position: 0, chosen: 2, flagged: true, seq: 4 }],
      now + 5_000,
    );
    expect(restored?.questions[0]).toMatchObject({
      chosen: 2,
      flagged: true,
      seq: 4,
    });
  });
  it("rejects submitted, mismatched and expired snapshots", () => {
    const storage = store();
    expect(
      writeAttemptSnapshot(storage, attempt, client, {
        ...view,
        status: "submitted",
      }),
    ).toBe(false);
    writeAttemptSnapshot(storage, attempt, client, view, now);
    expect(
      readAttemptSnapshot(
        storage,
        "00000000-0000-4000-8000-000000000003",
        client,
        now,
      ),
    ).toBeNull();
    expect(
      readAttemptSnapshot(storage, attempt, client, now + 25 * 60 * 60 * 1000),
    ).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("clears only the matching attempt/client snapshot", () => {
    const storage = store();
    writeAttemptSnapshot(storage, attempt, client, view, now);
    writeAttemptSnapshot(
      storage,
      attempt,
      "00000000-0000-4000-8000-000000000003",
      view,
      now,
    );
    clearAttemptSnapshot(storage, attempt, client);
    expect(storage.data.size).toBe(1);
  });
});
