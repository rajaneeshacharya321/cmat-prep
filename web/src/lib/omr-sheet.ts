// The long answer sheet of the test screens (T-118, D-033): one column per
// section, one row per question, all taken from exam_settings.
import type { MockFormat } from "./exam-settings";

export type OmrSection = {
  id: string;
  name: string;
  // The sheet row (counted from 0) where the section starts.
  start: number;
  count: number;
};

export type OmrLayout = { sections: readonly OmrSection[]; total: number };

export function omrLayout(format: MockFormat): OmrLayout {
  let start = 0;
  const sections = format.sections.map((section) => {
    const placed = {
      id: section.id,
      name: section.name,
      start,
      count: section.questions,
    };
    start += section.questions;
    return placed;
  });
  return { sections, total: start };
}

// The sheet row of each question: the next free row of the question's section.
export function rowsFor(
  layout: OmrLayout,
  sectionIds: readonly string[],
): number[] {
  const taken = new Map<string, number>();
  return sectionIds.map((id) => {
    const section = layout.sections.find((item) => item.id === id);
    if (!section) throw new Error(`The sheet has no section ${id}`);
    const used = taken.get(id) ?? 0;
    if (used >= section.count) throw new Error(`Section ${id} is full`);
    taken.set(id, used + 1);
    return section.start + used;
  });
}
