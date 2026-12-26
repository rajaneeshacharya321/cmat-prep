import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../public/sw.js", import.meta.url)),
  "utf8",
);
const origin = "https://site.test";

type Fetched = {
  ok: boolean;
  type: string;
  redirected: boolean;
  body: string;
  headers: { get(name: string): string | null };
};
const reply = (body: string): Fetched & Record<string, unknown> => ({
  ok: true,
  type: "basic",
  redirected: false,
  body,
  headers: {
    get: (name) =>
      name.toLowerCase() === "content-type" ? "text/html; charset=utf-8" : null,
  },
  clone: () => reply(body),
  text: async () => body,
});
const genericAttemptShell =
  '<!doctype html><title>Your test | CMAT Prep</title><p role="status">Loading your test…</p>';

function worker() {
  const stores = new Map<string, Map<string, unknown>>();
  const path = (key: string | { url: string }) =>
    new URL(typeof key === "string" ? key : key.url, origin).pathname;
  const entry = (key: string | { url: string }) => {
    const url = new URL(typeof key === "string" ? key : key.url, origin);
    return url.pathname + (url.search === "?resume" ? url.search : "");
  };
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, unknown>();
      stores.set(name, store);
      return {
        match: async (k: string) => store.get(entry(k)),
        put: async (k: string, v: unknown) => void store.set(entry(k), v),
        add: async (k: string) => void store.set(path(k), reply("offline")),
        keys: async () => [...store.keys()],
        delete: async (k: string) => store.delete(k),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const listeners: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(async (input: string | { url: string }) => {
    const current = path(input);
    if (current === "/tests/private")
      return reply(
        `${genericAttemptShell}<script>const attemptId = "private"</script>`,
      );
    if (/^\/tests\/[a-z0-9-]+$/.test(current))
      return reply(genericAttemptShell);
    return reply(
      current === "/sample"
        ? '<script src="/_next/static/a.js"></script><link href="/_next/static/css/b.css">'
        : current.endsWith(".css")
          ? "src: url(../media/f.woff2)"
          : `page ${current}`,
    );
  });
  runInNewContext(source, {
    caches,
    fetch,
    URL,
    Response: { error: () => "error" },
    self: {
      location: { origin },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      addEventListener: (type: string, f: (event: unknown) => void) => {
        listeners[type] = f;
      },
    },
  });
  const lifecycle = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const request = async (url: string, mode = "navigate", method = "GET") => {
    let answer: Promise<Fetched | string> | undefined;
    const waits: Promise<unknown>[] = [];
    listeners.fetch({
      request: { url: new URL(url, origin).href, mode, method },
      respondWith: (p: Promise<Fetched>) => (answer = p),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    const result = await answer;
    await Promise.all(waits);
    return result;
  };
  const saved = () => [...stores.values()].flatMap((s) => [...s.keys()]);
  return { fetch, stores, lifecycle, request, saved, listeners };
}

describe("service worker", () => {
  it("keeps a test screen's shell and start data for an offline reload", async () => {
    const w = worker();
    await w.lifecycle("install");
    const shell = `${genericAttemptShell}<script>__NEXT_CLIENT_RESUME=fetch(location.pathname+'?_rsc=abc_-1',{})</script>`;
    const data = {
      // A class name with "email" in it is not private data.
      ...reply('{"className":"entry-email"}'),
      headers: { get: () => "text/x-component" },
      clone: () => data,
    };
    w.fetch.mockImplementation(async (input) =>
      String(input).includes("_rsc=") ? data : reply(shell),
    );
    let done: Promise<unknown> = Promise.resolve();
    w.listeners.message({
      data: {
        type: "keep-attempt",
        path: "/tests/demo",
        files: ["/_next/static/lazy.js", "/api/attempts/demo"],
      },
      waitUntil: (p: Promise<unknown>) => (done = p),
    });
    await done;
    expect(w.saved()).toContain("/_next/static/lazy.js");
    expect(w.saved()).not.toContain("/api/attempts/demo");
    expect(w.fetch.mock.calls.map(([input]) => input)).toContain(
      "/tests/demo?_rsc=abc_-1",
    );

    w.fetch.mockRejectedValue(new Error("offline"));
    let answer: Promise<unknown> | undefined;
    w.listeners.fetch({
      request: {
        url: `${origin}/tests/demo?_rsc=abc_-1`,
        mode: "cors",
        method: "GET",
        headers: { get: () => "/_full" },
      },
      respondWith: (p: Promise<unknown>) => (answer = p),
      waitUntil: () => {},
    });
    expect(await answer).toBe(data);
    expect(((await w.request("/tests/demo")) as Fetched).body).toBe(shell);
  });

  it("saves page scripts and styles without eagerly downloading every font face", async () => {
    const w = worker();
    await w.lifecycle("install");
    expect(w.saved()).toEqual(
      expect.arrayContaining([
        "/offline.html",
        "/sample",
        "/dashboard",
        "/_next/static/a.js",
        "/_next/static/css/b.css",
      ]),
    );
    expect(w.saved()).not.toContain("/_next/static/media/f.woff2");
    expect(
      w.fetch.mock.calls.map(([input]) =>
        typeof input === "string" ? input : new URL(input.url).pathname,
      ),
    ).not.toContain("/_next/static/media/f.woff2");
  });

  it("caches a font face when the browser actually requests it", async () => {
    const w = worker();
    await w.lifecycle("install");
    const font = "/_next/static/media/f.woff2";
    expect(w.saved()).not.toContain(font);
    await w.request(font, "no-cors");
    expect(w.saved()).toContain(font);
  });

  it("serves a requested font from cache after the network disappears", async () => {
    const w = worker();
    await w.lifecycle("install");
    const font = "/_next/static/media/f.woff2";
    const first = (await w.request(font, "no-cors")) as Fetched;
    const fetchCount = w.fetch.mock.calls.length;

    w.fetch.mockRejectedValue(new Error("offline"));
    const second = (await w.request(font, "no-cors")) as Fetched;

    expect(second.body).toBe(first.body);
    expect(w.fetch).toHaveBeenCalledTimes(fetchCount);
  });

  it("never answers or keeps the API, sign-in, writes or other sites", async () => {
    const w = worker();
    for (const [url, mode, method] of [
      ["/api/v1/history", "cors", "GET"],
      ["/auth/callback?code=x", "navigate", "GET"],
      ["/sample", "navigate", "POST"],
      ["https://other.test/_next/static/a.js", "no-cors", "GET"],
      ["/account", "cors", "GET"],
    ])
      expect(await w.request(url, mode, method)).toBeUndefined();
    expect(w.saved()).toEqual([]);
  });

  it("does not keep pages outside its list", async () => {
    const w = worker();
    await w.request("/account");
    await w.request("/history");
    expect(w.saved()).toEqual([]);
  });

  it("serves the saved page, or the offline page, without a network", async () => {
    const w = worker();
    await w.lifecycle("install");
    w.fetch.mockRejectedValue(new Error("offline"));
    const sample = (await w.request("/sample?topic=x")) as Fetched;
    expect(sample.body).toContain("/_next/static/a.js");
    expect(((await w.request("/history")) as Fetched).body).toBe("offline");
  });

  it("keeps only a verified generic attempt shell, never personalized HTML", async () => {
    const w = worker();
    await w.lifecycle("install");
    await w.request("/tests/demo");
    await w.request("/tests/private");
    expect(w.saved()).toContain("/tests/demo");
    expect(w.saved()).not.toContain("/tests/private");
    w.fetch.mockRejectedValue(new Error("offline"));
    expect(((await w.request("/tests/demo")) as Fetched).body).toBe(
      genericAttemptShell,
    );
    expect(((await w.request("/tests/private")) as Fetched).body).toBe(
      "offline",
    );
  });
  it("keeps a visited guide and the privacy page for later", async () => {
    const w = worker();
    await w.lifecycle("install");
    await w.request("/guides/word-parts");
    await w.request("/privacy");
    await w.request("/guides/a/b");
    expect(w.saved()).not.toContain("/guides/a/b");
    w.fetch.mockRejectedValue(new Error("offline"));
    for (const path of ["/guides/word-parts", "/privacy"])
      expect(((await w.request(path)) as Fetched).body).toBe(`page ${path}`);
    expect(((await w.request("/guides/unvisited")) as Fetched).body).toBe(
      "offline",
    );
  });

  it("keeps the files of saved pages when it trims old ones", async () => {
    const w = worker();
    await w.lifecycle("install");
    // A font fetched by the browser is a dependency of the saved page too.
    await w.request("/_next/static/media/f.woff2", "no-cors");
    for (let i = 0; i < 160; i++)
      await w.request(`/_next/static/${i}.js`, "no-cors");
    const saved = w.saved();
    expect(saved).toEqual(
      expect.arrayContaining([
        "/_next/static/a.js",
        "/_next/static/css/b.css",
        "/_next/static/media/f.woff2",
        "/_next/static/159.js",
      ]),
    );
    expect(saved).not.toContain("/_next/static/0.js");
    expect(saved.filter((p) => p.startsWith("/_next/"))).toHaveLength(150);
  });

  it("asks the network first and drops caches of older versions", async () => {
    const w = worker();
    await w.lifecycle("install");
    const before = w.fetch.mock.calls.length;
    await w.request("/dashboard");
    expect(w.fetch.mock.calls.length).toBeGreaterThan(before);
    w.stores.set("cmat-pages-v0", new Map());
    w.stores.set("someone-else", new Map());
    await w.lifecycle("activate");
    expect([...w.stores.keys()]).not.toContain("cmat-pages-v0");
    expect([...w.stores.keys()]).toContain("someone-else");
  });
});
