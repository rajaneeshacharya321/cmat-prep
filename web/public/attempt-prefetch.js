(() => {
  // The attempt screen has already started its own loading: a late answer from
  // here would only sit on window and be read, out of date, on a later visit.
  if (window.__cmatAttemptPrefetchClosed) return;

  const match = /^\/tests\/([^/]+)\/?$/.exec(window.location.pathname);
  if (!match) return;

  const id = match[1];
  if (!id || id.length > 128) return;

  const request = fetch(`/api/attempts/${encodeURIComponent(id)}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { accept: "application/json" },
    // The same limit as the app's other requests (lib/timed-fetch.ts).
    signal: AbortSignal.timeout(20000),
  });
  // Mark an offline rejection handled before hydration consumes the same promise.
  void request.catch(() => undefined);

  Object.defineProperty(window, "__cmatAttemptPrefetch", {
    configurable: true,
    value: { id, request, at: Date.now() },
  });
})();
