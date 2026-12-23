// Practice picker v1 (T-050, part): which questions go into a practice set. It
// only chooses; loading and grading happen elsewhere.

export type Pickable = { id: string; category: string };

export type PracticeMode =
  | { kind: "topic"; category: string }
  | { kind: "mixed" }
  // Ids from the mistake notebook or the bookmarks, most wanted first.
  | { kind: "mistakes"; ids: readonly string[] }
  | { kind: "bookmarks"; ids: readonly string[] };

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

// Takes one question from each category in turn, so no topic crowds the set.
function mix<T extends Pickable>(
  pool: readonly T[],
  random: () => number,
): T[] {
  const groups = new Map<string, T[]>();
  for (const item of shuffled(pool, random)) {
    const group = groups.get(item.category) ?? [];
    group.push(item);
    groups.set(item.category, group);
  }
  const queues = shuffled(Array.from(groups.values()), random);
  const longest = Math.max(0, ...queues.map((queue) => queue.length));
  const out: T[] = [];
  for (let round = 0; round < longest; round += 1) {
    for (const queue of queues) {
      const item = queue[round];
      if (item) out.push(item);
    }
  }
  return out;
}

// At most `count` questions, never the same id twice. Fewer come back when the
// pool has fewer; ids that are no longer in the pool are skipped.
export function pickPractice<T extends Pickable>(
  pool: readonly T[],
  mode: PracticeMode,
  count: number,
  random: () => number = Math.random,
): T[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  const byId = new Map(pool.map((item) => [item.id, item]));
  const unique = Array.from(byId.values());
  let chosen: T[];
  if (mode.kind === "topic") {
    chosen = shuffled(
      unique.filter((item) => item.category === mode.category),
      random,
    );
  } else if (mode.kind === "mixed") {
    chosen = mix(unique, random);
  } else {
    chosen = Array.from(new Set(mode.ids), (id) => byId.get(id)).filter(
      (item): item is T => item !== undefined,
    );
  }
  return chosen.slice(0, count);
}
