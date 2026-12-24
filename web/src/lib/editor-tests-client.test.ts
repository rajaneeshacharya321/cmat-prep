import { describe, expect, it, vi } from "vitest";

import {
  fetchEditorTests,
  saveEditorTest,
  setTestPublished,
} from "./editor-tests-client";

const answering = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

const row = {
  slug: "a",
  title: "A",
  published: false,
  durationMinutes: 90,
  questions: 5,
  attempts: 0,
  validUntil: null,
};

describe("editor tests client", () => {
  it("reads the list and refuses another shape", async () => {
    expect(await fetchEditorTests(answering(200, [row]))).toEqual({
      ok: true,
      value: [row],
    });
    expect(await fetchEditorTests(answering(200, [{ slug: "a" }]))).toEqual({
      ok: false,
      error: "server_error",
    });
  });

  it("passes on the server's refusal", async () => {
    const answer = await fetchEditorTests(
      answering(403, { error: "not_editor" }),
    );
    expect(answer).toEqual({ ok: false, error: "not_editor" });
  });

  it("publishes with the flag in the body", async () => {
    const fetcher = answering(200, {});
    await setTestPublished("mock-1", true, fetcher);
    expect(fetcher.mock.calls[0][0]).toBe("/api/editor/tests/mock-1");
    expect(fetcher.mock.calls[0][1]?.body).toBe('{"published":true}');
  });

  it("sends nothing for text that is not a JSON object", async () => {
    const fetcher = answering(200, {});
    for (const text of ["{", "[1]", "3", "null"]) {
      expect(await saveEditorTest(text, fetcher)).toEqual({
        ok: false,
        error: "not_json",
      });
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});
