// One Tab stop for a row of buttons, arrow keys inside it (t189). A full answer
// sheet would otherwise take hundreds of Tab presses to cross.
import type { FocusEvent, KeyboardEvent, MouseEvent } from "react";

/** Where an arrow, Home or End moves to, or null for any other press. */
export function nextStop(
  pressed: string,
  at: number,
  count: number,
): number | null {
  if (at < 0 || count < 1) return null;
  if (pressed === "ArrowRight" || pressed === "ArrowDown") {
    return (at + 1) % count;
  }
  if (pressed === "ArrowLeft" || pressed === "ArrowUp") {
    return (at - 1 + count) % count;
  }
  if (pressed === "Home") return 0;
  if (pressed === "End") return count - 1;
  return null;
}

const buttons = (group: HTMLElement) =>
  [...group.querySelectorAll("button")].filter((button) => !button.disabled);

function onKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const stops = buttons(event.currentTarget);
  const to = nextStop(
    event.key,
    stops.indexOf(event.target as HTMLButtonElement),
    stops.length,
  );
  if (to === null) return;
  // The page's own arrow keys (next question) must not fire as well.
  event.preventDefault();
  event.stopPropagation();
  stops.forEach((button, i) => (button.tabIndex = i === to ? 0 : -1));
  stops[to].focus();
}

// Leaving the group puts the Tab stop back on the chosen answer.
function onBlur(event: FocusEvent<HTMLElement>) {
  const group = event.currentTarget;
  if (group.contains(event.relatedTarget)) return;
  const stops = buttons(group);
  const chosen =
    stops.find((b) => b.getAttribute("aria-current") === "step") ??
    stops.find((b) => b.getAttribute("aria-pressed") === "true") ??
    stops.find((b) => b.dataset.first === "true") ??
    stops[0];
  stops.forEach((button) => (button.tabIndex = button === chosen ? 0 : -1));
}

// A click answers without taking the focus, so the arrow keys keep turning
// questions for people who use the mouse.
function onMouseDown(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

export const rovingGroup = { onKeyDown, onBlur, onMouseDown };

/** The tabIndex of button `i`, where `chosen` is the answer (or null). */
export const stopIndex = (i: number, chosen: number | null): 0 | -1 =>
  i === (chosen ?? 0) ? 0 : -1;
