import { describe, expect, it, vi } from "vitest";

import {
  closeAccount,
  deleteMyAccountData,
  downloadMyData,
  LOCAL_DATA_KEYS,
} from "./account-client";

const answer = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({ status, json: async () => body });

const fakeStorage = () => {
  const removeItem = vi.fn();
  return { removeItem, get: () => ({ removeItem }) };
};

describe("downloadMyData", () => {
  it("returns the document as text", async () => {
    const res = await downloadMyData(answer(200, { sheets: [] }));
    expect(res).toEqual({ ok: true, value: '{\n  "sheets": []\n}' });
  });

  it("passes on the server's error code", async () => {
    const res = await downloadMyData(answer(401, { error: "not_signed_in" }));
    expect(res).toEqual({ ok: false, error: "not_signed_in" });
  });

  it("reports a failed request as network", async () => {
    const res = await downloadMyData(vi.fn().mockRejectedValue(new Error()));
    expect(res).toEqual({ ok: false, error: "network" });
  });
});

describe("closeAccount", () => {
  it("sends its own confirmation, then clears the browser copy", async () => {
    const doFetch = answer(200, { closed: true });
    const storage = fakeStorage();
    expect(await closeAccount(doFetch, storage.get)).toEqual({
      ok: true,
      value: null,
    });
    expect(doFetch.mock.calls[0][0]).toBe("/api/account/close");
    expect(doFetch.mock.calls[0][1].body).toBe(
      '{"confirm":"close my account"}',
    );
    expect(storage.removeItem).toHaveBeenCalledTimes(LOCAL_DATA_KEYS.length);
  });

  it("keeps the browser copy when the server refused", async () => {
    const storage = fakeStorage();
    const res = await closeAccount(
      answer(502, { error: "server_error" }),
      storage.get,
    );
    expect(res).toEqual({ ok: false, error: "server_error" });
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
});

describe("deleteMyAccountData", () => {
  it("sends the confirmation, then clears the browser copy", async () => {
    const doFetch = answer(200, { deleted: {} });
    const storage = fakeStorage();
    const res = await deleteMyAccountData(doFetch, storage.get);
    expect(res).toEqual({ ok: true, value: null });
    expect(doFetch.mock.calls[0][1].body).toBe('{"confirm":"delete my data"}');
    expect(storage.removeItem.mock.calls).toEqual(
      LOCAL_DATA_KEYS.map((key) => [key]),
    );
  });

  it("keeps the browser copy when the server refuses", async () => {
    const storage = fakeStorage();
    const res = await deleteMyAccountData(
      answer(502, { error: "server_error" }),
      storage.get,
    );
    expect(res).toEqual({ ok: false, error: "server_error" });
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("still succeeds when storage is blocked", async () => {
    const res = await deleteMyAccountData(answer(200, {}), () => {
      throw new Error("blocked");
    });
    expect(res.ok).toBe(true);
  });
});
