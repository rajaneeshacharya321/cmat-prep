// A small fixed-window limiter held in memory. It is best effort: on a
// serverless host each instance has its own counts, so it stops a runaway tab
// or a simple script, not a determined attacker (that is the host's job).
export type Hit = { ok: boolean; retryAfter: number };

export type Limiter = { hit: (key: string, now?: number) => Hit };

const MAX_KEYS = 5000;
// Keys come from a request header, so their length is capped too.
const MAX_KEY_LENGTH = 128;

export function createLimiter(limit: number, windowMs: number): Limiter {
  const windows = new Map<string, { start: number; count: number }>();

  function prune(now: number) {
    for (const [key, w] of windows) {
      if (now - w.start >= windowMs) windows.delete(key);
    }
  }

  return {
    hit(rawKey, now = Date.now()) {
      const key = rawKey.slice(0, MAX_KEY_LENGTH);
      if (windows.size > MAX_KEYS) prune(now);
      const w = windows.get(key);
      if (!w || now - w.start >= windowMs) {
        // Re-inserted at the end, so the first key is always the oldest window.
        windows.delete(key);
        // Pruning frees nothing while every window is still open: drop the
        // oldest, so the map cannot grow without end.
        while (windows.size > MAX_KEYS) {
          windows.delete(windows.keys().next().value as string);
        }
        windows.set(key, { start: now, count: 1 });
        return { ok: true, retryAfter: 0 };
      }
      w.count += 1;
      if (w.count <= limit) return { ok: true, retryAfter: 0 };
      return {
        ok: false,
        retryAfter: Math.max(1, Math.ceil((w.start + windowMs - now) / 1000)),
      };
    },
  };
}
