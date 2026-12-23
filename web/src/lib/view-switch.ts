// The switch between the sheet view and the plain Exam view (T-128, D-040).
// Switching starts a new attempt on the same questions, so it asks first when
// that would throw work away. This file is only the rule; the test screen holds
// the state and does the restart.

export type ViewSwitch = {
  // True while the screen shows the Exam view.
  exam: boolean;
  // True once the student was asked and has not answered yet.
  asking: boolean;
};

export type SwitchStep =
  // Ask the student to confirm: nothing changes yet.
  | { kind: "ask"; next: ViewSwitch }
  // Switch now: the screen flips the view and starts a new attempt.
  | { kind: "switch"; next: ViewSwitch };

// Answers and flags are the work an attempt holds. A seen mark alone is not.
export function hasWork(
  answers: readonly (number | null)[],
  flags: readonly boolean[],
): boolean {
  return answers.some((a) => a !== null) || flags.some(Boolean);
}

// One press of the switch button. With work to lose, the first press asks and
// the second (the confirmation) switches; with none it switches at once.
export function pressSwitch(state: ViewSwitch, work: boolean): SwitchStep {
  if (work && !state.asking) {
    return { kind: "ask", next: { exam: state.exam, asking: true } };
  }
  return { kind: "switch", next: { exam: !state.exam, asking: false } };
}
