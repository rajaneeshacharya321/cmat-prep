// Small stand-ins for the browser's localStorage and window, so the code that
// saves things in the browser can be tested in vitest's node environment. Tests
// that call them undo them with vi.unstubAllGlobals().

import { vi } from "vitest";

// Returns the stored items, so a test can read or seed them directly.
export function stubBrowser(): Map<string, string> {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  vi.stubGlobal("window", new EventTarget());
  return items;
}

// A browser that refuses all storage, as with cookies blocked: every call throws.
export function stubBlockedStorage() {
  const refuse = () => {
    throw new Error("storage is blocked");
  };
  vi.stubGlobal("localStorage", {
    getItem: refuse,
    setItem: refuse,
    removeItem: refuse,
  });
  vi.stubGlobal("window", new EventTarget());
}
