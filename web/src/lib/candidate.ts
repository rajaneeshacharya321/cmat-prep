// The candidate details at the top of the question paper (T-143 P7): name, roll
// number, programme and exam centre. Kept in this browser like the test
// settings; nothing is sent anywhere.
export type Candidate = {
  name: string;
  roll: string;
  programme: string;
  centre: string;
};

export const defaultCandidate: Candidate = {
  name: "",
  roll: "",
  programme: "",
  centre: "",
};

export const CANDIDATE_KEY = "cmat-candidate";
const MAX = 60;

// Whatever is missing, broken or of the wrong kind falls back to empty.
export function parseCandidate(raw: string | null): Candidate {
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (typeof saved !== "object" || saved === null) return defaultCandidate;
    const record = saved as Record<string, unknown>;
    const pick = (name: keyof Candidate) => {
      const value = record[name];
      return typeof value === "string" ? value.slice(0, MAX) : "";
    };
    return {
      name: pick("name"),
      roll: pick("roll"),
      programme: pick("programme"),
      centre: pick("centre"),
    };
  } catch {
    return defaultCandidate;
  }
}

const watchers = new Set<() => void>();
let current: Candidate | null = null;

// The same object until something changes, as useSyncExternalStore needs.
export function readCandidate(): Candidate {
  if (current === null) {
    try {
      current = parseCandidate(window.localStorage.getItem(CANDIDATE_KEY));
    } catch {
      current = defaultCandidate;
    }
  }
  return current;
}

export function saveCandidate(name: keyof Candidate, value: string) {
  current = { ...readCandidate(), [name]: value.slice(0, MAX) };
  try {
    window.localStorage.setItem(CANDIDATE_KEY, JSON.stringify(current));
  } catch {
    // Storage is blocked: the details last until the tab closes.
  }
  watchers.forEach((notify) => notify());
}

export function watchCandidate(notify: () => void) {
  function onStorage(event: StorageEvent) {
    // Another tab changed them (a null key means the storage was cleared).
    if (event.key !== null && event.key !== CANDIDATE_KEY) return;
    current = null;
    notify();
  }
  watchers.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    watchers.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}
