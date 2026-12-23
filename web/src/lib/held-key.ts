// Holding a key down fires keydown again and again. A repeat must not toggle an
// answer or a flag; arrows may still repeat to move through the questions.
const MARK_KEYS = new Set(["a", "b", "c", "d", "1", "2", "3", "4", "m"]);

export const isHeldMarkKey = (key: string, repeat: boolean) =>
  repeat && MARK_KEYS.has(key.toLowerCase());
