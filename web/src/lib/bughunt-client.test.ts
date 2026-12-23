// Bug hunt (t110): an HTML error page (a proxy 502, say) is a server fault, not
// a lost connection.
import { describe, expect, it } from "vitest";

import { deleteMyAccountData, downloadMyData } from "./account-client";
import type { FetchLike } from "./attempt-client";
import { loadBookmarks } from "./bookmark-client";
import { loadConsents } from "./consents-client";
import { sendReport } from "./report-client";

const htmlPage =
  (status: number): FetchLike =>
  async () => ({
    status,
    json: async () => {
      throw new SyntaxError("Unexpected token <");
    },
  });

const fault = { ok: false, error: "server_error" };

describe("a reply that is not JSON", () => {
  it("is a server fault in every client", async () => {
    const page = htmlPage(502);
    expect(await loadBookmarks(null, page)).toEqual(fault);
    expect(await loadConsents(page)).toEqual(fault);
    expect(await downloadMyData(page)).toEqual(fault);
    expect(await sendReport({ questionId: "q-1", kind: "typo" }, page)).toEqual(
      fault,
    );
  });

  it("never counts as a delete, even with status 200", async () => {
    const removed: string[] = [];
    const result = await deleteMyAccountData(htmlPage(200), () => ({
      removeItem: (key) => void removed.push(key),
    }));
    expect(result).toEqual(fault);
    expect(removed).toEqual([]);
  });
});
