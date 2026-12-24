// Browser side of /api/editor/tests (t221). The database decides who is an
// editor and whether a test is well formed; this asks and checks the answer.

export type EditorTest = {
  slug: string;
  title: string;
  published: boolean;
  durationMinutes: number;
  questions: number;
  attempts: number;
  validUntil: string | null;
};

export type Answer<T> = { ok: true; value: T } | { ok: false; error: string };

const failed = (error: string) => ({ ok: false as const, error });

async function call(
  url: string,
  body: string | null,
  fetcher: typeof fetch,
): Promise<Answer<unknown>> {
  let response: Response;
  try {
    response = await fetcher(url, {
      cache: "no-store",
      ...(body === null
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
          }),
    });
  } catch {
    return failed("network");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, value: data };
  const code = (data as { error?: unknown } | null)?.error;
  return failed(typeof code === "string" ? code : "server_error");
}

export function parseEditorTests(raw: unknown): EditorTest[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = raw.every((row) => {
    const test = row as Partial<EditorTest> | null;
    return (
      typeof test?.slug === "string" &&
      typeof test.title === "string" &&
      typeof test.published === "boolean" &&
      typeof test.durationMinutes === "number" &&
      typeof test.questions === "number" &&
      typeof test.attempts === "number" &&
      (test.validUntil === null || typeof test.validUntil === "string")
    );
  });
  return valid ? (raw as EditorTest[]) : null;
}

const one = (slug: string) => `/api/editor/tests/${encodeURIComponent(slug)}`;

export async function fetchEditorTests(
  fetcher: typeof fetch = fetch,
): Promise<Answer<EditorTest[]>> {
  const answer = await call("/api/editor/tests", null, fetcher);
  if (!answer.ok) return answer;
  const tests = parseEditorTests(answer.value);
  return tests ? { ok: true, value: tests } : failed("server_error");
}

export function fetchEditorTest(slug: string, fetcher: typeof fetch = fetch) {
  return call(one(slug), null, fetcher);
}

export function setTestPublished(
  slug: string,
  published: boolean,
  fetcher: typeof fetch = fetch,
) {
  return call(one(slug), JSON.stringify({ published }), fetcher);
}

export function deleteTest(slug: string, fetcher: typeof fetch = fetch) {
  return call(one(slug), JSON.stringify({ delete: true }), fetcher);
}

// The text an editor pasted. Refused here only when it is not a JSON object.
export async function saveEditorTest(
  text: string,
  fetcher: typeof fetch = fetch,
): Promise<Answer<unknown>> {
  let test: unknown;
  try {
    test = JSON.parse(text);
  } catch {
    return failed("not_json");
  }
  if (typeof test !== "object" || test === null || Array.isArray(test)) {
    return failed("not_json");
  }
  return call("/api/editor/tests", JSON.stringify(test), fetcher);
}
