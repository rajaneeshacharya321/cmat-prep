import { parseTestList, type TestList } from "./tests-api";

export type TestPageState = {
  list: TestList | null;
  error: string | null;
};

// The server page sends only the same validated test-list fields as the API.
// Error codes are already mapped by withStudent and remain safe to render.
export function parseTestPageState(
  status: number,
  body: unknown,
): TestPageState {
  if (status === 200) {
    const list = parseTestList(body);
    return list ? { list, error: null } : { list: null, error: "server_error" };
  }
  const error =
    typeof body === "object" &&
    body !== null &&
    typeof (body as { error?: unknown }).error === "string"
      ? (body as { error: string }).error
      : "server_error";
  return { list: null, error };
}
