// What "Surprise me" does besides dealing a new sheet. In a fixed order, so
// every press is different until all of them have been seen.

export type SurpriseId = "cat" | "dark" | "chiya" | "squadron" | "stars";

export const surprises: readonly { id: SurpriseId; caption: string }[] = [
  { id: "cat", caption: "A cat just walked over your sheet." },
  { id: "dark", caption: "Load shedding! Your pointer is the torch." },
  { id: "chiya", caption: "Chiya break. Mind the ring." },
  { id: "squadron", caption: "The whole back bench launched at once." },
  { id: "stars", caption: "Gold stars, for no reason at all." },
];

export function surpriseAt(press: number) {
  return surprises[press % surprises.length];
}
